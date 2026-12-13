export type CsvValue = string | number | null | undefined;

function escapeCell(value: CsvValue) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Serialises rows to RFC 4180 style CSV. A UTF-8 BOM is prepended so spreadsheet
 * apps open accented characters correctly.
 */
export function toCsv(rows: CsvValue[][]) {
  const body = rows
    .map((row) => row.map(escapeCell).join(","))
    .join("\r\n");
  return `\uFEFF${body}\r\n`;
}

export function csvResponse(csv: string, filename: string) {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
