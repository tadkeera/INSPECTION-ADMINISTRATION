import type { CsvRowIssue } from '../domain/types';
import { canonicalHeader } from '../domain/headerAliases';
import { formatNumber } from '../utils/format';

export interface ParsedCsvRow {
  rowNumber: number;
  values: Record<string, string>;
}

export interface ParsedCsv {
  headers: string[];
  rows: ParsedCsvRow[];
  issues: CsvRowIssue[];
}

function pushField(row: string[], value: string): void {
  row.push(value.trim());
}

export function parseCsv(text: string): ParsedCsv {
  const input = text.replace(/^\uFEFF/, '');
  const rawRows: Array<{ values: string[]; lineNumber: number }> = [];
  const issues: CsvRowIssue[] = [];
  let row: string[] = [];
  let value = '';
  let inQuotes = false;
  let afterClosingQuote = false;
  let physicalLine = 1;
  let rowStartLine = 1;

  const finishRow = () => {
    pushField(row, value);
    const isBlank = row.every((cell) => !cell.trim());
    if (!isBlank) rawRows.push({ values: row, lineNumber: rowStartLine });
    row = [];
    value = '';
    afterClosingQuote = false;
    rowStartLine = physicalLine;
  };

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    const next = input[index + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        value += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
        afterClosingQuote = true;
      } else {
        value += char;
        if (char === '\n') physicalLine += 1;
        else if (char === '\r' && next !== '\n') physicalLine += 1;
      }
      continue;
    }

    if (char === '"') {
      if (value.trim() === '' && !afterClosingQuote) {
        value = '';
        inQuotes = true;
      } else {
        issues.push({ rowNumber: rowStartLine, field: 'csv', message: 'علامة اقتباس في موضع غير صالح.' });
        value += char;
      }
      continue;
    }
    if (char === ',' ) {
      pushField(row, value);
      value = '';
      afterClosingQuote = false;
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && next === '\n') index += 1;
      physicalLine += 1;
      finishRow();
      continue;
    }
    if (afterClosingQuote && !/\s/.test(char)) {
      issues.push({ rowNumber: rowStartLine, field: 'csv', message: 'توجد بيانات بعد علامة اقتباس مغلقة.' });
      afterClosingQuote = false;
    }
    value += char;
  }

  if (inQuotes) issues.push({ rowNumber: rowStartLine, field: 'csv', message: 'حقل مقتبس لم تُغلق علامتا اقتباسه.' });
  if (value.length > 0 || row.length > 0) finishRow();
  if (rawRows.length === 0) return { headers: [], rows: [], issues: [...issues, { rowNumber: 1, field: 'header', message: 'الملف فارغ أو لا يحتوي صف عناوين.' }] };

  const headers = rawRows[0].values.map(canonicalHeader);
  if (headers.some((header) => !header)) issues.push({ rowNumber: rawRows[0].lineNumber, field: 'header', message: 'يوجد عنوان عمود فارغ.' });
  const seen = new Set<string>();
  for (const header of headers) {
    if (seen.has(header)) issues.push({ rowNumber: rawRows[0].lineNumber, field: header, message: `عنوان العمود «${header}» مكرر.` });
    seen.add(header);
  }
  if (headers.length === 1 && headers[0] === 'department' && rawRows.length === 1) {
    issues.push({ rowNumber: 1, field: 'rows', message: 'لا توجد صفوف بيانات بعد العناوين.' });
  }

  const rows: ParsedCsvRow[] = [];
  for (const raw of rawRows.slice(1)) {
    if (raw.values.length !== headers.length) {
      issues.push({
        rowNumber: raw.lineNumber,
        field: 'row',
        message: `عدد الحقول (${formatNumber(raw.values.length)}) لا يطابق عدد العناوين (${formatNumber(headers.length)}).`,
      });
    }
    const values: Record<string, string> = {};
    headers.forEach((header, position) => { values[header] = raw.values[position] ?? ''; });
    rows.push({ rowNumber: raw.lineNumber, values });
  }
  if (rows.length === 0 && rawRows.length > 1) issues.push({ rowNumber: 2, field: 'rows', message: 'لا توجد صفوف بيانات صالحة.' });
  return { headers, rows, issues };
}

export function decodeCsvBytes(buffer: ArrayBuffer, encoding: 'utf-8' | 'windows-1256' = 'utf-8'): string {
  return new TextDecoder(encoding, { fatal: false }).decode(buffer).replace(/^\uFEFF/, '');
}

export function encodeCsvUtf8Bom(text: string): Blob {
  return new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' });
}
