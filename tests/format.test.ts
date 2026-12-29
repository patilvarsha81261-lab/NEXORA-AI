import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateEstimatedCost,
  formatInteger,
  formatUsdEstimate,
  prettyPrintJsonIfValid,
} from '../src/lib/format.ts';

test('calculateEstimatedCost returns null when rates or token metadata are missing', () => {
  assert.equal(calculateEstimatedCost(1000, 500, null, null), null);
  assert.equal(calculateEstimatedCost(null, null, 1, 5), null);
});

test('calculateEstimatedCost accurately computes estimates from user-supplied rates', () => {
  const result = calculateEstimatedCost(500_000, 250_000, 2, 8);
  assert.ok(result);
  assert.equal(result.inputCost, 1);
  assert.equal(result.outputCost, 2);
  assert.equal(result.totalCost, 3);
});

test('formatUsdEstimate displays Not configured when null', () => {
  assert.equal(formatUsdEstimate(null), 'Not configured');
  assert.equal(formatUsdEstimate(0.00001), '<$0.0001');
  assert.equal(formatUsdEstimate(0.0123), '$0.0123');
});

test('formatInteger renders dash for missing counts', () => {
  assert.equal(formatInteger(null), '—');
  assert.equal(formatInteger(undefined), '—');
});

test('prettyPrintJsonIfValid formats valid JSON and preserves invalid text', () => {
  const valid = prettyPrintJsonIfValid('{"a":1}');
  assert.equal(valid.valid, true);
  assert.equal(valid.formatted, '{\n  "a": 1\n}');

  const invalid = prettyPrintJsonIfValid('not json');
  assert.equal(invalid.valid, false);
  assert.equal(invalid.formatted, 'not json');
});
