import { Resolver } from 'node:dns/promises';
import type { DnsRecord, RecordType } from './csv.ts';

export type ResolveOptions = {
  types: RecordType[];
  timeoutMs: number;
  concurrency: number;
};

const DEFAULT_TYPES: RecordType[] = ['A', 'CNAME'];
const NEWLINE = String.fromCharCode(10);

function isAlphaNumeric(char: string): boolean {
  const code = char.charCodeAt(0);
  return (code >= 48 && code <= 57) || (code >= 97 && code <= 122);
}

function isLabel(label: string): boolean {
  if (label.length === 0 || label.length > 63) return false;
  if (!isAlphaNumeric(label[0]) || !isAlphaNumeric(label[label.length - 1])) return false;
  for (const char of label) {
    if (!isAlphaNumeric(char) && char !== '-') return false;
  }
  return true;
}

export function isDomainName(value: string): boolean {
  if (value.length === 0 || value.length > 253) return false;
  const labels = value.split('.');
  if (labels.length < 2) return false;
  return labels.every(isLabel);
}

export function parseDomainList(text: string): string[] {
  const seen = new Set<string>();
  const domains: string[] = [];
  const lines = text.split(NEWLINE);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    let domain = line.toLowerCase();
    if (domain.endsWith('.')) domain = domain.slice(0, -1);
    if (!isDomainName(domain)) {
      throw new Error('invalid domain on line ' + String(index + 1) + ': ' + line);
    }
    if (!seen.has(domain)) {
      seen.add(domain);
      domains.push(domain);
    }
  }
  return domains;
}

export function isRecordType(value: string): value is RecordType {
  return value === 'A' || value === 'CNAME';
}

export function parseTypes(input: string): RecordType[] {
  const parts = input.split(',').map((part) => part.trim().toUpperCase()).filter((part) => part.length > 0);
  if (parts.length === 0) throw new Error('at least one record type is required');
  const result: RecordType[] = [];
  for (const part of parts) {
    if (!isRecordType(part)) throw new Error('unsupported record type: ' + part);
    if (!result.includes(part)) result.push(part);
  }
  return result;
}

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  if (error instanceof Error && error.message.length > 0) return error.message;
  return 'EUNKNOWN';
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('ETIMEDOUT')), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function lookup(resolver: Resolver, domain: string, type: RecordType, timeoutMs: number): Promise<string[]> {
  if (type === 'A') return withTimeout(resolver.resolve4(domain), timeoutMs);
  return withTimeout(resolver.resolveCname(domain), timeoutMs);
}

export async function resolveDomain(domain: string, options: Partial<ResolveOptions> = {}): Promise<DnsRecord[]> {
  const types = options.types ?? DEFAULT_TYPES;
  const timeoutMs = options.timeoutMs ?? 4000;
  const resolver = new Resolver();
  const rows: DnsRecord[] = [];
  for (const type of types) {
    try {
      const values = await lookup(resolver, domain, type, timeoutMs);
      if (values.length === 0) {
        rows.push({ domain, type, value: '', status: 'empty', detail: 'no records' });
        continue;
      }
      for (const value of values) {
        rows.push({ domain, type, value, status: 'ok', detail: '' });
      }
    } catch (error) {
      rows.push({ domain, type, value: '', status: 'error', detail: errorCode(error) });
    }
  }
  return rows;
}

export async function resolveBatch(domains: string[], options: Partial<ResolveOptions> = {}): Promise<DnsRecord[]> {
  const types = options.types ?? DEFAULT_TYPES;
  const timeoutMs = options.timeoutMs ?? 4000;
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? 8));
  const rowsByDomain: DnsRecord[][] = new Array(domains.length);
  let nextIndex = 0;
  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= domains.length) return;
      rowsByDomain[index] = await resolveDomain(domains[index], { types, timeoutMs });
    }
  }
  const workerCount = Math.min(concurrency, domains.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return rowsByDomain.flat();
}
