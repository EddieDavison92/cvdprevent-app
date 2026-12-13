import { describe, expect, it } from 'vitest';
import type { IndicatorWithData, TimePeriod } from '@/lib/api/types';
import { buildPeriodReview, changeSince } from '@/lib/utils/period-review';

const period = { EndDate: 'Tue, 30 Jun 2026 00:00:00 GMT', TimePeriodID: 34 } as TimePeriod;

function indicator(current: number | null, year: number | null, quarter: number | null, code = 'CVDP007HYP') {
  return {
    IndicatorCode: code,
    IndicatorShortName: `Measure (${code})`,
    IndicatorName: 'Treatment with medication',
    FormatDisplayName: 'Proportion %',
    Categories: [{
      MetricCategoryTypeName: 'Sex',
      MetricCategoryName: 'Persons',
      Data: { Value: current, TimePeriodID: 34 },
      TimeSeries: [
        { EndDate: '2026-03-31', Value: quarter },
        { EndDate: '2025-06-30', Value: year },
        { EndDate: '2025-12-31', Value: 25 },
        { EndDate: '2026-06-30', Value: 90 },
      ],
    }],
  } as IndicatorWithData;
}

describe('calendar comparisons', () => {
  it('distinguishes an annual gain from a quarterly fall even with unsorted, sparse data', () => {
    const local = indicator(70.87, 68.27, 74.01);
    const { rows } = buildPeriodReview([local], period, 'year');
    expect(rows[0]).toMatchObject({ title: 'Measure', areaChange: 2.6, baselineChange: null, progress: 2.6 });
    expect(rows[0].points.at(-4)?.area).toBeNull();
    expect(changeSince(rows[0].points, 'area', 'quarter')).toBe(-3.14);
    expect(buildPeriodReview([local], period, 'quarter').rows[0].progress).toBe(-3.14);
  });

  it('can lose ground while improving, and respects the lower-is-better override', () => {
    const local = [indicator(80, 79, 78), indicator(0, 1, 2, 'CVDP006HYP')];
    const comparison = [indicator(1, 1, 1, 'CVDP006HYP'), indicator(77, 74, 73)];
    const { rows } = buildPeriodReview(local, period, 'year', comparison);
    expect(rows.map(r => [r.code, r.progress])).toEqual([['CVDP007HYP', -2], ['CVDP006HYP', 1]]);
    expect(rows[1].points.at(-1)).toMatchObject({ area: 0, baseline: 1 });
  });

  it('does not substitute another release or rank against an absent comparator', () => {
    const local = indicator(80, 79, null);
    expect(buildPeriodReview([local], period, 'quarter').rows).toHaveLength(0);
    expect(buildPeriodReview([local], period, 'year', []).rows).toHaveLength(0);
    const baseline = indicator(20, null, 18);
    expect(buildPeriodReview([local], period, 'year', [baseline]).rows).toHaveLength(0);
    baseline.Categories[0].Data.TimePeriodID = 33;
    expect(buildPeriodReview([baseline], period, 'quarter').rows).toHaveLength(0);
    expect(buildPeriodReview([indicator(null, 12, 13)], period, 'year').rows).toHaveLength(0);
  });

  it('keeps rates, outcomes, recording measures and unreviewed codes out of the ranking', () => {
    const rate = { ...indicator(1, 2, 3), FormatDisplayName: 'Rate per 100,000' };
    const other = ['CVDP001HYP', 'CVDP001ADMN', 'CVDP999NEW'].map(code => indicator(1, 2, 3, code));
    expect(buildPeriodReview([rate, ...other], period, 'year')).toEqual({ rows: [], eligible: 0 });
  });
});
