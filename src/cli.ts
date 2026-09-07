#!/usr/bin/env -S node --experimental-strip-types
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { RecordType } from './csv.ts';
import { toCsv } from './csv.ts';
import { parseDomainList, parseTypes, resolveBatch } from './resolver.ts';

const NEWLINE = String.fromCharCode(10);
const USAGE = [
  'Usage: dnsbatch <domains.txt> [options]',
  '',
  'Options:',
  '  --types <list>        Comma-separated record types (default: A,CNAME)',
  '  --timeout <ms>        Per-query timeout in milliseconds (default: 4000)',
  '  --concurrency <n>     Domains resolved in parallel (default: 8)',
  '  --out <file>          Write CSV to a file instead of stdout',
  '  -h, --help            Show this message',
].join(NEWLINE) + NEWLINE;

export type CliOptions = {
  input: string;
  types: RecordType[];
  timeoutMs: number;
  concurrency: number;
  out?: string;
};

function positiveInteger(value: string, name: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(name + ' must be a positive integer');
  }
  return number;
}

export function parseCliArgs(argv: string[]): CliOptions {
  const parsed = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      types: { type: 'string', default: 'A,CNAME' },
      timeout: { type: 'string', default: '4000' },
      concurrency: { type: 'string', default: '8' },
      out: { type: 'string' },
    },
  });
  const input = parsed.positionals[0];
  if (!input) throw new Error('missing domains file');
  return {
    input,
    types: parseTypes(parsed.values.types),
    timeoutMs: positiveInteger(parsed.values.timeout, 'timeout'),
    concurrency: positiveInteger(parsed.values.concurrency, 'concurrency'),
    out: parsed.values.out,
  };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE);
    return 0;
  }
  try {
    const options = parseCliArgs(argv);
    const text = await readFile(options.input, 'utf8');
    const domains = parseDomainList(text);
    if (domains.length === 0) {
      process.stderr.write('dnsbatch: no domains found' + NEWLINE);
      return 2;
    }
    const rows = await resolveBatch(domains, {
      types: options.types,
      timeoutMs: options.timeoutMs,
      concurrency: options.concurrency,
    });
    const csv = toCsv(rows);
    if (options.out) {
      await writeFile(options.out, csv, 'utf8');
    } else {
      process.stdout.write(csv);
    }
    return rows.some((row) => row.status === 'error') ? 1 : 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write('dnsbatch: ' + message + NEWLINE);
    return 2;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main().then((code) => {
    process.exitCode = code;
  });
}
