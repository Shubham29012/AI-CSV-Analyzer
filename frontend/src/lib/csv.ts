import Papa from "papaparse";

export interface CsvPreview {
  headers: string[];
  rows: Record<string, string>[];
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export class CsvValidationError extends Error {}

export function assertValidCsvFile(file: File): void {
  const isCsvExtension = file.name.toLowerCase().endsWith(".csv");
  const isCsvMime = file.type === "text/csv" || file.type === "application/vnd.ms-excel" || file.type === "";

  if (!isCsvExtension || !isCsvMime) {
    throw new CsvValidationError("Please upload a .csv file.");
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new CsvValidationError("File is too large. Maximum supported size is 5MB.");
  }

  if (file.size === 0) {
    throw new CsvValidationError("The selected file is empty.");
  }
}

export function parseCsvFile(file: File): Promise<CsvPreview> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
      complete: (results) => {
        if (results.errors.length > 0) {
          const critical = results.errors.find((e) => e.type !== "FieldMismatch");
          if (critical) {
            reject(new CsvValidationError(critical.message));
            return;
          }
        }

        const headers = results.meta.fields ?? [];
        if (headers.length === 0 || results.data.length === 0) {
          reject(new CsvValidationError("No data rows found in this CSV."));
          return;
        }

        resolve({ headers, rows: results.data });
      },
      error: (error: Error) => reject(error),
    });
  });
}
