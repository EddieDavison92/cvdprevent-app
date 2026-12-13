import { getPersonsCategory } from '@/lib/api/indicators';
import type { IndicatorCategoryData, IndicatorWithData, TimePeriod } from '@/lib/api/types';
import { classifyIndicator } from '@/lib/constants/indicator-sections';
import { cleanIndicatorTitle } from '@/lib/seo';

export type ReviewWindow = 'year' | 'quarter';

export interface ReviewPoint {
  label: string;
  area: number | null;
  baseline: number | null;
}

export interface ReviewRow {
  code: string;
  id: number;
  title: string;
  definition: string;
  lowerIsBetter: boolean;
  points: ReviewPoint[];
  areaChange: number;
  baselineChange: number | null;
  progress: number;
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function monthIndex(date: string) {
  const d = new Date(date);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

export function reviewQuarters(period: TimePeriod) {
  const end = monthIndex(period.EndDate);
  return Array.from({ length: 9 }, (_, i) => {
    const month = end - (8 - i) * 3;
    return { month, label: dateFormat.format(Date.UTC(Math.floor(month / 12), month % 12, 1)) };
  });
}

function observations(category: IndicatorCategoryData | undefined, period: TimePeriod) {
  const values = new Map<number, number>();
  if (!category || category.Data.TimePeriodID !== period.TimePeriodID) return values;
  const end = monthIndex(period.EndDate);
  for (const point of category.TimeSeries) {
    const month = monthIndex(point.EndDate);
    if (month < end && point.Value != null && Number.isFinite(point.Value)) values.set(month, point.Value);
  }
  // A historical series can outlive a suppressed or withdrawn current result.
  const current = category.Data.Value;
  if (current != null && Number.isFinite(current)) values.set(end, current);
  return values;
}

export function changeSince(points: ReviewPoint[], field: 'area' | 'baseline', window: ReviewWindow) {
  const latest = points.at(-1)?.[field];
  const previous = points.at(window === 'year' ? -5 : -2)?.[field];
  return latest == null || previous == null ? null : Number((latest - previous).toFixed(6));
}

/** Match calendar quarters, leaving gaps for missing releases and newly formed areas. */
export function buildPeriodReview(
  indicators: IndicatorWithData[],
  period: TimePeriod,
  window: ReviewWindow,
  baseline?: IndicatorWithData[],
) {
  const months = reviewQuarters(period);
  const comparison = new Map(baseline?.map(item => [item.IndicatorCode, item]));
  const rows: ReviewRow[] = [];
  let eligible = 0;

  for (const indicator of indicators) {
    const { source, section, lowerIsBetter } = classifyIndicator(indicator);
    if (source !== 'mapped' || section.id === 'prevalence' || section.id === 'outcomes'
      || !indicator.FormatDisplayName.includes('%')) continue;
    eligible++;
    const other = comparison.get(indicator.IndicatorCode);
    const area = observations(getPersonsCategory(indicator), period);
    const reference = observations(other?.FormatDisplayName.includes('%') ? getPersonsCategory(other) : undefined, period);
    const points = months.map(({ month, label }) => ({
      label,
      area: area.get(month) ?? null,
      baseline: reference.get(month) ?? null,
    }));
    const areaChange = changeSince(points, 'area', window);
    const baselineChange = changeSince(points, 'baseline', window);
    if (areaChange === null || (baseline && baselineChange === null)) continue;

    // Positive means more favourable movement, including on lower-is-better measures.
    const progress = (areaChange - (baselineChange ?? 0)) * (lowerIsBetter ? -1 : 1);
    rows.push({
      code: indicator.IndicatorCode,
      id: indicator.IndicatorID,
      title: cleanIndicatorTitle(indicator.IndicatorShortName),
      definition: indicator.IndicatorName,
      lowerIsBetter,
      points,
      areaChange,
      baselineChange,
      progress: Number(progress.toFixed(6)),
    });
  }

  rows.sort((a, b) => a.progress - b.progress || a.code.localeCompare(b.code));
  return { rows, eligible };
}
