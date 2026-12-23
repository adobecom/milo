import assert from 'node:assert/strict';
import test from 'node:test';
import { hodgesLehmann, median, midranks, wilcoxonGreater } from '../stats.js';

test('median handles odd, even and empty samples without mutating observations', () => {
  const values = [10, -2, 3];
  assert.equal(median(values), 3);
  assert.deepEqual(values, [10, -2, 3]);
  assert.equal(median([10, -2, 3, 5]), 4);
  assert.ok(Number.isNaN(median([])));
});

test('Hodges-Lehmann uses Walsh averages rather than the sample median or mean', () => {
  assert.equal(hodgesLehmann([1, 2, 10]), 3.75);
  assert.equal(hodgesLehmann([1, 2, 3, 100]), 2.75);
  assert.equal(hodgesLehmann([-1, -2, -10]), -3.75);
  assert.equal(hodgesLehmann([10, 10, 10, 10, -1000]), 10);
  assert.ok(Number.isNaN(hodgesLehmann([])));
});

test('midranks average tied ranks and preserve the original observation order', () => {
  assert.deepEqual(midranks([3, 1, 1, 4, 3]), [3.5, 1.5, 1.5, 5, 3.5]);
});

test('Wilcoxon matches hand-enumerated one-sided sign distributions', () => {
  [
    { differences: [1, 2, 3], n: 3, wPlus: 6, p: 1 / 8 },
    { differences: [-1, -2, -3], n: 3, wPlus: 0, p: 1 },
    { differences: [1, -2, 3], n: 3, wPlus: 4, p: 3 / 8 },
  ].forEach(({ differences, ...expected }) => {
    assert.deepEqual(wilcoxonGreater(differences), expected);
  });
});

test('Wilcoxon retains exact tails with fractional and fully tied ranks', () => {
  assert.deepEqual(wilcoxonGreater([1, -1, 2]), { n: 3, wPlus: 4.5, p: 3 / 8 });
  assert.deepEqual(wilcoxonGreater(Array(7).fill(200)), { n: 7, wPlus: 28, p: 1 / 128 });
});

test('Wilcoxon ignores nonfinite values and near-zero differences', () => {
  const result = wilcoxonGreater([0, 1e-10, NaN, Infinity, -Infinity, 1, -2, 3]);
  assert.deepEqual(result, { n: 3, wPlus: 4, p: 3 / 8 });
  assert.deepEqual(wilcoxonGreater([0, -0, 1e-10, NaN]), { n: 0, wPlus: 0, p: 1 });
  assert.deepEqual(wilcoxonGreater([1e-10], { zero: 0 }), { n: 1, wPlus: 1, p: 1 / 2 });
});
