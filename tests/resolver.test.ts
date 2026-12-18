import test from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../src/csv.ts';
import type { DnsRecord } from '../src/csv.ts';
import { isDomainName, parseDomainList, parseTypes } from '../src/resolver.ts';
import { parseCliArgs } from '../src/cli.ts';

const NEWLINE = String.fromCharCode(10);
const QUOTE = String.fromCharCode(34);

test('parseDomainList skips comments and duplicates', () => {
  const text = ['# comment', 'Alpha.Test.', '', 'beta.test', 'alpha.test'].join(NEWLINE);
  assert.deepEqual(parseDomainList(text), ['alpha.test', 'beta.test']);
});

test('parseDomainList rejects bad labels', () => {
  assert.throws(() => parseDomainList('-bad.test'), /invalid domain/);
});

test('parseTypes normalizes and deduplicates', () => {
  assert.deepEqual(parseTypes('A, cname, A'), ['A', 'CNAME']);
});

test('parseTypes rejects unsupported types', () => {
  assert.throws(() => parseTypes('MX'), /unsupported record type/);
});

test('isDomainName checks labels', () => {
  assert.equal(isDomainName('alpha.test'), true);
  assert.equal(isDomainName('alpha..test'), false);
  assert.equal(isDomainName('-alpha.test'), false);
  assert.equal(isDomainName('alpha'), false);
});

test('toCsv quotes values with commas', () => {
  const rows: DnsRecord[] = [
    { domain: 'alpha.test', type: 'A', value: '192.0.2.1', status: 'ok', detail: '' },
    { domain: 'beta.test', type: 'CNAME', value: 'target.test', status: 'error', detail: 'no, records' },
  ];
  const expected = [
    'domain,type,value,status,detail',
    'alpha.test,A,192.0.2.1,ok,',
    'beta.test,CNAME,target.test,error,' + QUOTE + 'no, records' + QUOTE,
  ].join(NEWLINE) + NEWLINE;
  assert.equal(toCsv(rows), expected);
});

test('toCsv writes only the header for no rows', () => {
  assert.equal(toCsv([]), 'domain,type,value,status,detail' + NEWLINE);
});

test('parseCliArgs reads options', () => {
  const options = parseCliArgs(['domains.txt', '--types', 'a,cname', '--timeout', '2500', '--concurrency', '3']);
  assert.equal(options.input, 'domains.txt');
  assert.deepEqual(options.types, ['A', 'CNAME']);
  assert.equal(options.timeoutMs, 2500);
  assert.equal(options.concurrency, 3);
});

test('parseCliArgs rejects a missing file', () => {
  assert.throws(() => parseCliArgs(['--types', 'A']), /missing domains file/);
});
