export type RecordType = 'A' | 'CNAME';
export type LookupStatus = 'ok' | 'empty' | 'error';

export type DnsRecord = {
  domain: string;
  type: RecordType;
  value: string;
  status: LookupStatus;
  detail: string;
};

const HEADER = 'domain,type,value,status,detail';
const QUOTE = String.fromCharCode(34);
const NEWLINE = String.fromCharCode(10);
const CARRIAGE_RETURN = String.fromCharCode(13);

export function escapeCsv(value: string): string {
  const needsQuotes = value.includes(QUOTE) || value.includes(',') || value.includes(NEWLINE) || value.includes(CARRIAGE_RETURN);
  if (!needsQuotes) return value;
  return QUOTE + value.split(QUOTE).join(QUOTE + QUOTE) + QUOTE;
}

export function toCsv(rows: DnsRecord[]): string {
  const lines = [HEADER];
  for (const row of rows) {
    lines.push([
      escapeCsv(row.domain),
      row.type,
      escapeCsv(row.value),
      row.status,
      escapeCsv(row.detail),
    ].join(','));
  }
  return lines.join(NEWLINE) + NEWLINE;
}
