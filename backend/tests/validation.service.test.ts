import { describe, expect, it } from "vitest";
import { sanitizeExtractedRecord } from "../src/services/validation.service";

describe("sanitizeExtractedRecord", () => {
  it("skips records with neither email nor mobile", () => {
    const outcome = sanitizeExtractedRecord({ name: "John Doe" });
    expect(outcome.record).toBeNull();
    expect(outcome.reason).toMatch(/email or mobile/i);
  });

  it("keeps a record with only an email", () => {
    const outcome = sanitizeExtractedRecord({ name: "John Doe", email: "john@example.com" });
    expect(outcome.record).not.toBeNull();
    expect(outcome.record?.email).toBe("john@example.com");
  });

  it("blanks an invalid crm_status and notes the original value", () => {
    const outcome = sanitizeExtractedRecord({
      email: "a@b.com",
      crm_status: "INTERESTED",
    });
    expect(outcome.record?.crm_status).toBe("");
    expect(outcome.record?.crm_note).toMatch(/INTERESTED/);
  });

  it("blanks an invalid data_source", () => {
    const outcome = sanitizeExtractedRecord({
      email: "a@b.com",
      data_source: "random_project",
    });
    expect(outcome.record?.data_source).toBe("");
  });

  it("blanks an unparseable created_at and keeps a note", () => {
    const outcome = sanitizeExtractedRecord({
      email: "a@b.com",
      created_at: "not-a-real-date",
    });
    expect(outcome.record?.created_at).toBe("");
    expect(outcome.record?.crm_note).toMatch(/Unparsed date/);
  });

  it("accepts a valid ISO created_at", () => {
    const outcome = sanitizeExtractedRecord({
      email: "a@b.com",
      created_at: "2026-05-13 14:20:48",
    });
    expect(outcome.record?.created_at).toBe("2026-05-13 14:20:48");
  });
});
