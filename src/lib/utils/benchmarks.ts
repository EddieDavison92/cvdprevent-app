import type { Indicator } from '@/lib/api/types';
import { classifyIndicator } from '@/lib/constants/indicator-sections';

export const MAX_COMPARISONS = 6;

export function selectedCodes(param: string | null) {
  const codes = (param ?? '').split(',').filter(code => /^CVDP\d+[A-Z]+$/.test(code));
  return [...new Set(codes)].slice(0, MAX_COMPARISONS);
}

export function benchmarkDirection(indicator: Indicator) {
  const { section, lowerIsBetter, source } = classifyIndicator(indicator);
  if (source !== 'mapped' || section.id === 'prevalence') return null;
  return lowerIsBetter ? 'lower' : 'higher';
}

export type ResultMatrix = Map<string, Map<number, number | null>>;

/** Each tied value gets the mean percentile of the places it occupies. */
export function benchmarkScores(areaCodes: string[], indicators: Indicator[], matrix: ResultMatrix) {
  const totals = new Map<string, { total: number; count: number }>();
  for (const indicator of indicators) {
    const direction = benchmarkDirection(indicator);
    if (!direction) continue;
    const values = areaCodes.flatMap(code => {
      const value = matrix.get(code)?.get(indicator.IndicatorID);
      return value == null || !Number.isFinite(value) ? [] : [{ code, value }];
    }).sort((a, b) => direction === 'lower' ? a.value - b.value : b.value - a.value);
    if (values.length < 2) continue;
    for (let i = 0; i < values.length;) {
      let end = i + 1;
      while (end < values.length && values[end].value === values[i].value) end++;
      const percentile = 100 * (1 - (i + end - 1) / 2 / (values.length - 1));
      for (let j = i; j < end; j++) {
        const { code } = values[j];
        const score = totals.get(code) ?? { total: 0, count: 0 };
        totals.set(code, { total: score.total + percentile, count: score.count + 1 });
      }
      i = end;
    }
  }
  return new Map([...totals].map(([code, { total, count }]) => [code, { value: total / count, count }]));
}

export function formatGap(value: number) {
  const decimals = Math.abs(value) > 0 && Math.abs(value) < 0.01 ? 3 : 2;
  return `${value > 0 ? '+' : ''}${value.toFixed(decimals)}`;
}
