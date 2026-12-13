import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEnglandSnapshot } from '@/lib/api/england-snapshot';

afterEach(() => vi.unstubAllGlobals());

describe('national homepage snapshot', () => {
  it('matches the current catalogue and period, keeps zero and omits failed series', async () => {
    const request = vi.fn(async (url: string) => {
      if (url.endsWith('/timePeriod')) return Response.json({ timePeriodList: [
        { TimePeriodID: 30, EndDate: '2026-06-30', TimePeriodName: 'To June 2026' },
        { TimePeriodID: 15, EndDate: '2025-06-30', TimePeriodName: 'To June 2025' },
      ] });
      if (url.includes('/indicator/list?')) return Response.json({ indicatorList: [
        { IndicatorID: 99, IndicatorCode: 'CVDP007HYP', FormatDisplayName: 'Proportion %' },
        { IndicatorID: 44, IndicatorCode: 'CVDP002SMOK', FormatDisplayName: 'Proportion %' },
      ] });
      if (url.includes('/personsTimeSeriesByIndicator/99?areaID=1')) return Response.json({
        Data: { AreaID: 1, InequalityMarkers: [{ MetricCategoryTypeName: 'Sex', CategoryData: [
          { MetricCategoryName: 'Persons', TimePeriodID: 30, Value: 70 },
          { MetricCategoryName: 'Persons', TimePeriodID: 15, Value: 0 },
          { MetricCategoryName: 'Male', TimePeriodID: 30, Value: 80 },
        ] }] },
      });
      return new Response(null, { status: 503 });
    });
    vi.stubGlobal('fetch', request);
    const data = await getEnglandSnapshot();
    expect(data).toHaveLength(1);
    expect(data[0].points.at(-1)).toMatchObject({ label: 'Jun 2026', area: 70 });
    expect(data[0].points.at(-2)?.area).toBeNull();
    expect(data[0].points.at(-5)?.area).toBe(0);
    expect(request.mock.calls.some(([url]) => url.includes('/indicator?'))).toBe(false);
  });

  it('keeps search available if periods cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unavailable')));
    expect(await getEnglandSnapshot()).toEqual([]);
  });
});
