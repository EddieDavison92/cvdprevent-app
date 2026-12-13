import { describe, expect, it } from 'vitest';
import type { Indicator } from '@/lib/api/types';
import { benchmarkScores, selectedCodes, type ResultMatrix } from '@/lib/utils/benchmarks';

const indicator = (code: string, id = 1) => ({ IndicatorCode: code, IndicatorID: id } as Indicator);
const bp = indicator('CVDP007HYP');
const overtreatment = indicator('CVDP006HYP', 2);
const prevalence = indicator('CVDP001HYP', 3);
const data: ResultMatrix = new Map([
  ['A', new Map([[1, 72], [2, 0], [3, 12]])],
  ['B', new Map([[1, 72], [2, 1], [3, 16]])],
  ['C', new Map([[1, 70], [2, null], [3, 20]])],
  ['D', new Map([[1, null], [2, null], [3, 12]])],
]);
const areas = [...data.keys()];

describe('benchmark comparison', () => {
  it('awards tied values the midrank regardless of order', () => {
    for (const codes of [areas, [...areas].reverse()]) {
      const scores = benchmarkScores(codes, [bp], data);
      expect(scores.get('A')?.value).toBe(75);
      expect(scores.get('B')?.value).toBe(75);
      expect(scores.get('C')?.value).toBe(0);
      expect(scores.has('D')).toBe(false);
    }
  });

  it('ranks a real zero, respects polarity and counts only comparable measures', () => {
    const scores = benchmarkScores(areas, [bp, overtreatment, prevalence], data);
    expect(scores.get('A')).toEqual({ value: 87.5, count: 2 });
    expect(scores.get('B')).toEqual({ value: 37.5, count: 2 });
    expect(scores.get('C')).toEqual({ value: 0, count: 1 });
    expect(scores.has('D')).toBe(false);
  });

  it('never scores a single observation or recorded prevalence', () => {
    expect(benchmarkScores(['A', 'D'], [bp, prevalence], data).size).toBe(0);
    expect(benchmarkScores(areas, [prevalence], data).size).toBe(0);
  });

  it('deduplicates and bounds the selection in shared links', () => {
    expect(selectedCodes('CVDP007HYP,invalid,CVDP007HYP,CVDP006HYP')).toEqual(['CVDP007HYP', 'CVDP006HYP']);
    expect(selectedCodes(Array.from({ length: 10 }, (_, i) => 'CVDP00' + i + 'AF').join(','))).toHaveLength(6);
  });
});
