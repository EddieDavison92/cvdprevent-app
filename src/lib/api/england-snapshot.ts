import { ENGLAND_AREA_ID } from '@/lib/constants/geography';
import { monthIndex, reviewQuarters, type ReviewPoint } from '@/lib/utils/period-review';
import { fetchApi } from './client';
import { getIndicators } from './indicators';
import { getLatestPeriod, getTimePeriods, isStandardPeriod } from './time-periods';
import { SYSTEM_LEVELS } from './types';

const measures = [
  { code: 'CVDP007HYP', label: 'Blood pressure', title: 'Blood pressure at target in people with recorded hypertension' },
  { code: 'CVDP012CHOL', label: 'Cholesterol', title: 'Cholesterol at target in people with recorded cardiovascular disease' },
  { code: 'CVDP002SMOK', label: 'Smoking', title: 'Smokers with CVD or risk factors offered support or treatment' },
];

export interface SnapshotMeasure {
  code: string;
  label: string;
  title: string;
  id: number;
  points: ReviewPoint[];
}

interface PersonsSeries {
  Data: {
    AreaID: number;
    InequalityMarkers: {
      MetricCategoryTypeName: string;
      CategoryData: { MetricCategoryName: string; TimePeriodID: number; Value: number | null }[];
    }[];
  };
}

/** Pre-render just the three series. A missing indicator must not block organisation search. */
export async function getEnglandSnapshot(): Promise<SnapshotMeasure[]> {
  try {
    const periods = (await getTimePeriods()).filter(isStandardPeriod);
    const latest = getLatestPeriod(periods, 'standard');
    if (!latest) return [];
    const catalogue = await getIndicators(latest.TimePeriodID, SYSTEM_LEVELS.ENGLAND);
    const months = new Map(periods.map(p => [p.TimePeriodID, monthIndex(p.EndDate)]));
    const results = await Promise.allSettled(measures.map(async measure => {
      const item = catalogue.find(i => i.IndicatorCode === measure.code);
      if (!item?.FormatDisplayName.includes('%')) return null;
      const { Data } = await fetchApi<PersonsSeries>(
        `/indicator/personsTimeSeriesByIndicator/${item.IndicatorID}?areaID=${ENGLAND_AREA_ID}`, 'Data',
      );
      if (Data.AreaID !== ENGLAND_AREA_ID) return null;
      const sex = Data.InequalityMarkers.find(m => m.MetricCategoryTypeName === 'Sex');
      const values = new Map<number, number>();
      for (const point of sex?.CategoryData ?? []) {
        const month = months.get(point.TimePeriodID);
        if (month != null && point.MetricCategoryName === 'Persons' && point.Value != null) {
          values.set(month, point.Value);
        }
      }
      const points = reviewQuarters(latest).map(({ label, month }) => ({
        label, area: values.get(month) ?? null, baseline: null,
      }));
      if (points.at(-1)?.area == null) return null;
      return { ...measure, id: item.IndicatorID, points };
    }));
    return results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
  } catch {
    return [];
  }
}
