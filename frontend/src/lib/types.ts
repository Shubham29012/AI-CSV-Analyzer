export const CRM_STATUS_VALUES = [
  "GOOD_LEAD_FOLLOW_UP",
  "DID_NOT_CONNECT",
  "BAD_LEAD",
  "SALE_DONE",
] as const;

export const DATA_SOURCE_VALUES = [
  "leads_on_demand",
  "meridian_tower",
  "eden_park",
  "varah_swamy",
  "sarjapur_plots",
] as const;

export interface CrmRecord {
  created_at: string;
  name: string;
  email: string;
  country_code: string;
  mobile_without_country_code: string;
  company: string;
  city: string;
  state: string;
  country: string;
  lead_owner: string;
  crm_status: string;
  crm_note: string;
  data_source: string;
  possession_time: string;
  description: string;
}

export const CRM_FIELDS: (keyof CrmRecord)[] = [
  "created_at",
  "name",
  "email",
  "country_code",
  "mobile_without_country_code",
  "company",
  "city",
  "state",
  "country",
  "lead_owner",
  "crm_status",
  "crm_note",
  "data_source",
  "possession_time",
  "description",
];

export interface SkippedRecord {
  row: Record<string, unknown>;
  reason: string;
  rowIndex: number;
}

export interface ImportResult {
  records: CrmRecord[];
  skipped: SkippedRecord[];
  totalImported: number;
  totalSkipped: number;
}

export type JobStatus = "pending" | "processing" | "completed" | "failed";
export type JobErrorCode = "quota_exceeded";

export interface JobProgressEvent {
  type: "progress" | "done" | "error";
  completedBatches: number;
  totalBatches: number;
  processedRows: number;
  totalRows: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
  result?: ImportResult;
  message?: string;
  errorCode?: JobErrorCode;
  retryAfterMs?: number | null;
}

export interface UploadCsvResponse {
  jobId: string;
  totalRows: number;
  totalBatches: number;
}

export type ImportStep = "upload" | "preview" | "processing" | "results";
