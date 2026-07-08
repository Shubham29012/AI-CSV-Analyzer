import { parse } from "csv-parse/sync";

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
}

/**
 * Parses a raw CSV buffer into headers + row objects without assuming any
 * fixed column names. Trims stray BOM characters and tolerates ragged rows.
 */
export function parseCsvBuffer(buffer: Buffer): ParsedCsv {
  const content = buffer.toString("utf-8").replace(/^﻿/, "");

  const records: Record<string, string>[] = parse(content, {
    columns: (headerRow: string[]) => headerRow.map((h) => h.trim()),
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
    bom: true,
  });

  const headers = records.length > 0 ? Object.keys(records[0]) : [];

  return { headers, rows: records };
}
