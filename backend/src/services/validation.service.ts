import {
  CRM_FIELDS,
  CRM_STATUS_VALUES,
  DATA_SOURCE_VALUES,
  CrmRecord,
} from "../types/crm";

export interface RawExtractedRecord {
  [key: string]: unknown;
}

export interface ValidationOutcome {
  record: CrmRecord | null;
  reason: string | null;
}

function toStringField(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function isValidDate(value: string): boolean {
  if (!value) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime());
}

/**
 * Enforces the CRM contract on a single AI-extracted record: normalizes
 * shape, blanks out invalid enum values, and skips records that have
 * neither an email nor a mobile number. This is a safety net independent
 * of whatever the model returned, since the AI output cannot be trusted
 * blindly for a downstream CRM import.
 */
export function sanitizeExtractedRecord(raw: RawExtractedRecord): ValidationOutcome {
  const record = {} as CrmRecord;

  for (const field of CRM_FIELDS) {
    record[field] = toStringField(raw[field]) as never;
  }

  if (record.crm_status && !CRM_STATUS_VALUES.includes(record.crm_status as never)) {
    record.crm_note = [record.crm_note, `Original status: ${record.crm_status}`]
      .filter(Boolean)
      .join(" | ");
    record.crm_status = "";
  }

  if (record.data_source && !DATA_SOURCE_VALUES.includes(record.data_source as never)) {
    record.crm_note = [record.crm_note, `Original source: ${record.data_source}`]
      .filter(Boolean)
      .join(" | ");
    record.data_source = "";
  }

  if (record.created_at && !isValidDate(record.created_at)) {
    record.crm_note = [record.crm_note, `Unparsed date: ${record.created_at}`]
      .filter(Boolean)
      .join(" | ");
    record.created_at = "";
  }

  if (!record.email && !record.mobile_without_country_code) {
    return { record: null, reason: "No email or mobile number found" };
  }

  return { record, reason: null };
}
