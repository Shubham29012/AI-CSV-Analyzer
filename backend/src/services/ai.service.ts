import OpenAI from "openai";
import { CRM_STATUS_VALUES, DATA_SOURCE_VALUES } from "../types/crm";
import { RawExtractedRecord } from "./validation.service";

const MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const BASE_URL = process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1";

// Cached by the key's own value (not just "has it been set once") so a live
// .env reload with a rotated key takes effect on the very next call.
let cached: { apiKey: string; client: OpenAI } | null = null;
function getClient(): OpenAI {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured on the server");
  }
  if (cached?.apiKey !== apiKey) {
    // The SDK retries 429s/5xxs internally by default, underneath our own
    // withRetry/fallback logic - that hides latency and double-retries on
    // top of our smarter (and quota-aware) retry handling. We own retries.
    cached = { apiKey, client: new OpenAI({ apiKey, baseURL: BASE_URL, maxRetries: 0 }) };
  }
  return cached.client;
}

/**
 * A "tokens per day" 429 means the whole account is out of quota until
 * Groq's daily reset - retrying or splitting the batch can only fail the
 * same way, so callers should treat this as fatal instead of burning time
 * on backoff attempts that cannot possibly succeed.
 */
export function isDailyQuotaExceeded(error: unknown): boolean {
  return error instanceof OpenAI.APIError && error.status === 429 && /tokens per day|\bTPD\b/i.test(error.message ?? "");
}

/**
 * Groq's own error message embeds the real wait time (e.g. "try again in
 * 8m58.272s" or "2h20m5.856s"). Parsing it out lets the UI show a clean
 * countdown instead of Groq's raw org-id-and-token-counts error text.
 */
export function parseRetryAfterMs(message: string | undefined | null): number | null {
  if (!message) return null;
  const match = message.match(/try again in\s+(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  if (!match) return null;

  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  if (hours === 0 && minutes === 0 && seconds === 0) return null;

  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

export interface BatchExtractionOutcome {
  records: RawExtractedRecord[];
  skipped: { rowIndex: number; reason: string }[];
}

const EXTRACTION_TOOL_NAME = "submit_crm_batch";

const EXTRACTION_TOOL: OpenAI.Chat.Completions.ChatCompletionTool = {
  type: "function",
  function: {
    name: EXTRACTION_TOOL_NAME,
    description:
      "Submit the CRM-mapped results for every row in the provided batch. Every input row index must appear exactly once, either in `records` or in `skipped`.",
    parameters: {
      type: "object",
      properties: {
        records: {
          type: "array",
          description: "Rows successfully mapped to the CRM schema.",
          items: {
            type: "object",
            properties: {
              source_row_index: { type: "integer", description: "0-based index of this row within the batch." },
              created_at: { type: "string", description: "Lead creation date/time, parseable by JS `new Date()`. Empty string if unknown." },
              name: { type: "string" },
              email: { type: "string", description: "First/primary email address only." },
              country_code: { type: "string", description: "e.g. +91" },
              mobile_without_country_code: { type: "string", description: "Mobile number without the country code, first number only." },
              company: { type: "string" },
              city: { type: "string" },
              state: { type: "string" },
              country: { type: "string" },
              lead_owner: { type: "string" },
              crm_status: {
                type: "string",
                description: `One of: ${CRM_STATUS_VALUES.join(", ")}, or empty string if none confidently apply.`,
              },
              crm_note: {
                type: "string",
                description:
                  "Remarks, follow-up notes, extra emails/phone numbers beyond the first, and any other useful info that doesn't fit another field.",
              },
              data_source: {
                type: "string",
                description: `One of: ${DATA_SOURCE_VALUES.join(", ")}, or empty string if none confidently match.`,
              },
              possession_time: { type: "string" },
              description: { type: "string" },
            },
            required: ["source_row_index"],
          },
        },
        skipped: {
          type: "array",
          description: "Rows that could not be mapped because they have neither an email nor a mobile number.",
          items: {
            type: "object",
            properties: {
              source_row_index: { type: "integer" },
              reason: { type: "string" },
            },
            required: ["source_row_index", "reason"],
          },
        },
      },
      required: ["records", "skipped"],
    },
  },
};

function buildSystemPrompt(): string {
  return `You are a meticulous data-mapping engine for GrowEasy CRM's lead importer.

You will receive a JSON array of raw CSV rows exported from arbitrary, unknown sources (Facebook Lead Ads, Google Ads, real-estate CRMs, sales reports, manually built spreadsheets, etc). Column names, casing, language, ordering, and layout are NOT fixed and vary per file. Your job is to intelligently infer which raw column(s) correspond to each target CRM field below, using column names, sample values, and context - not exact string matching.

Target CRM fields:
- created_at: lead creation date/time. Must be a value JavaScript's \`new Date(value)\` can parse (e.g. "2026-05-13 14:20:48" or an ISO string). If the source format is ambiguous or unparseable, leave it empty rather than guessing wrong.
- name: the lead/contact's full name.
- email: the primary email address.
- country_code: phone country calling code (e.g. "+91"). Infer from a combined phone number, a country field, or leave empty if unknown - do not default to a guess.
- mobile_without_country_code: the mobile number with the country code stripped out.
- company: company/organization name.
- city, state, country: location fields.
- lead_owner: the salesperson/agent/user assigned to this lead.
- crm_status: MUST be exactly one of ${CRM_STATUS_VALUES.join(", ")}, or "" if nothing in the row confidently maps to one of these. Never invent a value outside this list.
- crm_note: remarks, follow-up notes, additional comments, and any extra emails/phone numbers beyond the first one for that row, plus any other useful information from the row that doesn't fit another field.
- data_source: MUST be exactly one of ${DATA_SOURCE_VALUES.join(", ")}, or "" if none match confidently. Never invent a value outside this list.
- possession_time: property possession timeframe, if present (real estate leads).
- description: any additional free-text description.

Rules you MUST follow:
1. If a row contains multiple email addresses, use only the first as \`email\` and append the rest to \`crm_note\`.
2. If a row contains multiple mobile numbers, use only the first as \`mobile_without_country_code\` and append the rest to \`crm_note\`.
3. If a row has neither an email address nor a mobile number anywhere in its fields, put it in \`skipped\` with a short reason instead of \`records\`. Do not fabricate a contact value to avoid skipping.
4. Never leave a row out entirely - every row index from the input must appear exactly once, in either \`records\` or \`skipped\`.
5. Leave a target field as an empty string "" when the source data does not contain that information. Do not guess or hallucinate values.
6. Keep every field a plain single-line string (no embedded raw newlines); use "\\n" if you must represent a line break inside crm_note or description.
7. Call the ${EXTRACTION_TOOL_NAME} tool exactly once with the complete batch result. Do not respond with plain text.`;
}

interface BatchRowInput {
  rowIndex: number;
  data: Record<string, string>;
}

export async function extractCrmBatch(
  rows: Record<string, string>[],
  startIndex: number
): Promise<BatchExtractionOutcome> {
  const groq = getClient();

  const payload: BatchRowInput[] = rows.map((data, i) => ({ rowIndex: i, data }));

  const response = await groq.chat.completions.create({
    model: MODEL,
    max_tokens: 8192,
    messages: [
      { role: "system", content: buildSystemPrompt() },
      {
        role: "user",
        content: `Map the following ${rows.length} CSV rows (0-based indices, as they appear in this batch) to the GrowEasy CRM schema:\n\n${JSON.stringify(payload, null, 2)}`,
      },
    ],
    tools: [EXTRACTION_TOOL],
    tool_choice: { type: "function", function: { name: EXTRACTION_TOOL_NAME } },
  });

  const toolCall = response.choices[0]?.message?.tool_calls?.[0];

  if (!toolCall || toolCall.type !== "function") {
    throw new Error("AI response did not include the expected structured tool call");
  }

  let input: {
    records?: Array<RawExtractedRecord & { source_row_index: number }>;
    skipped?: Array<{ source_row_index: number; reason: string }>;
  };

  try {
    input = JSON.parse(toolCall.function.arguments);
  } catch {
    throw new Error("AI tool call arguments were not valid JSON");
  }

  const records = (input.records || []).map((r) => ({
    ...r,
    __sourceRowIndex: startIndex + r.source_row_index,
  }));

  const skipped = (input.skipped || []).map((s) => ({
    rowIndex: startIndex + s.source_row_index,
    reason: s.reason || "Skipped by AI extraction",
  }));

  return { records, skipped };
}
