'use client';

import { useState } from 'react';
import { Users } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { IndicatorWithData, TimePeriod } from '@/lib/api/types';
import { getMarkerGroupLabel, markerKey, type PopulationDimension } from '@/lib/utils/quality-improvement';
import { INEQUALITY_DIMENSIONS } from '@/lib/utils/improvement-lenses';
import { formatDemographicCategoryLabel } from '@/lib/utils/demographics';
import { formatNumber } from '@/lib/utils/format';
import { formatGap } from '@/lib/utils/benchmarks';
import { monthIndex, type ReviewWindow } from '@/lib/utils/period-review';

interface GroupReviewProps {
  indicator: IndicatorWithData;
  name: string;
  comparison?: string;
  baseline?: IndicatorWithData;
  window: ReviewWindow;
  period: TimePeriod;
}

export function GroupReview({ indicator, name, comparison, baseline, window, period }: GroupReviewProps) {
  const [dimension, setDimension] = useState<PopulationDimension>('Deprivation quintile');
  const groups = indicator.Categories.filter(c => c.MetricCategoryName !== 'Persons'
    && (c.MetricCategoryTypeName === 'Sex' || !c.CategoryAttribute || c.CategoryAttribute === 'Persons'));
  const dimensions = INEQUALITY_DIMENSIONS.filter(d => groups.some(c => c.MetricCategoryTypeName === d));
  if (!dimensions.length) return null;
  const active = dimensions.includes(dimension) ? dimension : dimensions[0];
  const previous = monthIndex(period.EndDate) - (window === 'year' ? 12 : 3);
  const rows = groups.filter(c => c.MetricCategoryTypeName === active)
    .sort((a, b) => a.MetricCategoryOrder - b.MetricCategoryOrder);
  const references = new Map(baseline?.Categories.map(c => [markerKey(c), c.Data]));
  const latest = period.TimePeriodID;

  return (
    <Dialog>
      <DialogTrigger className="inline-flex items-center gap-1 text-xs font-semibold text-nhs-blue hover:underline">
        <Users className="size-4" aria-hidden />Compare groups
      </DialogTrigger>
      <DialogContent className="max-w-4xl p-4 sm:p-6">
        <DialogTitle className="pr-10 leading-snug">{indicator.IndicatorShortName}</DialogTitle>
        <DialogDescription className="mt-1">{name} · {period.TimePeriodName}</DialogDescription>
        <div className="my-4 flex flex-wrap gap-1">
          {dimensions.map(d => (
            <button key={d} aria-pressed={d === active} onClick={() => setDimension(d)}
              className="rounded-md px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 aria-pressed:bg-nhs-blue aria-pressed:text-white">
              {getMarkerGroupLabel(d)}
            </button>
          ))}
        </div>
        <p className="mb-2 text-xs text-slate-600 sm:hidden">Swipe across for all columns.</p>
        <div className="overflow-auto" role="region" aria-label="Group comparisons" tabIndex={0}>
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="bg-slate-50 text-xs text-slate-700">
              <tr className="[&>th]:p-2">
                <th scope="col" className="sticky left-0 bg-slate-50 text-left">Group</th>
                <th scope="col">Result</th>
                <th scope="col">Eligible</th>
                <th scope="col">Change over {window}</th>
                {comparison && <th scope="col">{comparison}</th>}
                {comparison && <th scope="col">Gap</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(category => {
                const { Data: data } = category;
                const key = markerKey(category);
                const ref = references.get(key);
                const refValue = ref?.TimePeriodID === latest ? ref?.Value : null;
                const prior = category.TimeSeries.find(p => monthIndex(p.EndDate) === previous)?.Value;
                const value = data.TimePeriodID === latest ? data.Value : null;
                const suppressed = /suppress/i.test(data.ValueNote ?? '');
                return (
                  <tr key={key} className="border-b [&>*]:p-2">
                    <th scope="row" className="sticky left-0 bg-white text-left font-medium">{formatDemographicCategoryLabel(category.MetricCategoryName)}</th>
                    <td className="whitespace-nowrap">
                      {value == null ? suppressed ? 'Suppressed' : '—' : `${value.toFixed(2)}%`}
                      {value != null && data.LowerConfidenceLimit != null && data.UpperConfidenceLimit != null && (
                        <span className="block text-xs text-slate-600">{data.LowerConfidenceLimit.toFixed(2)}–{data.UpperConfidenceLimit.toFixed(2)}%</span>
                      )}
                    </td>
                    <td>{value == null || data.Denominator == null ? '—' : formatNumber(data.Denominator)}</td>
                    <td className="whitespace-nowrap">{value == null || prior == null ? '—' : formatGap(value - prior) + ' pp'}</td>
                    {comparison && <td>{refValue == null ? '—' : `${refValue.toFixed(2)}%`}</td>}
                    {comparison && <td className="whitespace-nowrap">{value == null || refValue == null ? '—' : formatGap(value - refValue) + ' pp'}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-600">
          Ranges show published confidence intervals. Eligible is the group denominator.
          {comparison && ' Gap is the local result minus the comparison for the same group.'} Changes are in percentage points (pp).
          These results are unadjusted and may reflect differences in population mix.
        </p>
      </DialogContent>
    </Dialog>
  );
}
