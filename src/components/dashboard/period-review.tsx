'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, ChevronRight, Download } from 'lucide-react';
import { getAreaDisplayName } from '@/lib/api/areas';
import type { Area, IndicatorWithData, TimePeriod } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { downloadCSV } from '@/lib/utils/csv';
import { buildUrl } from '@/lib/utils/url';
import { buildPeriodReview, changeSince, type ReviewRow, type ReviewWindow } from '@/lib/utils/period-review';
import { COMPARISON_TOLERANCE } from '@/lib/constants/comparison';
import { TrendSection } from '@/components/indicator-detail/trend-section';
import { GroupReview } from './group-review';

interface PeriodReviewProps {
  indicators: IndicatorWithData[];
  area: Area;
  period: TimePeriod;
  comparison?: { name: string; indicators: IndicatorWithData[] };
}

const pp = (value: number | null) => value == null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(2)} pp`;

function Result({ name, row, field }: { name: string; row: ReviewRow; field: 'area' | 'baseline' }) {
  const value = row.points.at(-1)![field]!;
  return (
    <tr className="grid grid-cols-3 gap-y-1 border-t border-slate-100 py-2 text-left tabular-nums sm:table-row sm:text-right">
      <th scope="row" className="col-span-3 pr-2 text-left font-medium sm:py-2">
        <span className={cn('mr-1.5 inline-block w-4 align-middle border-t-[3px]', field === 'area' ? 'border-nhs-blue' : 'border-nhs-dark-grey')} />
        {name}
      </th>
      <td className="font-semibold"><span className="block font-normal text-slate-600 sm:hidden">{row.points.at(-1)!.label}</span>{value.toFixed(2)}%</td>
      <td><span className="block text-slate-600 sm:hidden">Quarter</span>{pp(changeSince(row.points, field, 'quarter'))}</td>
      <td><span className="block text-slate-600 sm:hidden">Year</span>{pp(changeSince(row.points, field, 'year'))}</td>
    </tr>
  );
}

function ReviewDetail({ row, name, comparison, window, indicator, baseline, period }: {
  row: ReviewRow; name: string; comparison?: string; window: ReviewWindow; indicator: IndicatorWithData;
  baseline?: IndicatorWithData; period: TimePeriod;
}) {
  const params = useSearchParams();
  const start = row.points.at(window === 'year' ? -5 : -2)!;
  const latest = row.points.at(-1)!;
  const position = (point: typeof latest) => {
    const gap = point.area! - point.baseline!;
    return gap === 0 ? 'level with' : `${Math.abs(gap).toFixed(2)} pp ${gap > 0 ? 'above' : 'below'}`;
  };
  return (
    <div className="min-w-0 px-4 py-4 sm:px-6" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-600">
        <span>{row.code} · {row.lowerIsBetter ? 'Lower' : 'Higher'} is better</span>
        <div className="flex flex-wrap gap-3">
          <GroupReview name={name} comparison={comparison} window={window} indicator={indicator} baseline={baseline} period={period} />
          <Link href={buildUrl(`/dashboard/${row.id}`, params)} className="inline-flex items-center gap-1 font-semibold text-nhs-blue hover:underline">
            Indicator details <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
      <h3 className="mt-2 text-lg font-semibold leading-snug text-slate-950">{row.title}</h3>
      <p className="mt-1 text-sm text-slate-600">{row.definition}</p>
      <TrendSection compact indicator={indicator} areaName={name} baselineName={comparison} isEngland={!comparison}
        areaTrendData={row.points.map(p => ({ period: p.label, value: p.area }))}
        baselineTrendData={comparison ? row.points.map(p => ({ period: p.label, value: p.baseline })) : []}
      />
      <table className="block w-full text-xs text-slate-800 sm:table sm:text-sm">
        <thead className="hidden text-right text-xs text-slate-600 sm:table-header-group">
          <tr>
            <th scope="col" className="pb-2 text-left font-normal">Area</th>
            <th scope="col" className="pb-2 font-normal">{latest.label}</th>
            <th scope="col" className="px-1 pb-2 font-normal">Quarter</th>
            <th scope="col" className="pb-2 font-normal">Year</th>
          </tr>
        </thead>
        <tbody className="block sm:table-row-group">
          <Result name={name} row={row} field="area" />
          {comparison && <Result name={comparison} row={row} field="baseline" />}
        </tbody>
      </table>
      <p className="mt-1 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {comparison
          ? `The local result was ${position(start)} ${comparison} in ${start.label}. It is now ${position(latest)} ${comparison}.`
          : `England recorded ${start.area!.toFixed(2)}% in ${start.label} and ${latest.area!.toFixed(2)}% in ${latest.label}.`}
      </p>
    </div>
  );
}

function exportReview(rows: ReviewRow[], area: Area, window: ReviewWindow, comparison?: string) {
  downloadCSV(rows.map(row => {
    const start = row.points.at(window === 'year' ? -5 : -2)!;
    const end = row.points.at(-1)!;
    return {
      Code: row.code, Indicator: row.title, 'Lower is better': row.lowerIsBetter,
      Start: start.label, End: end.label, 'Start (%)': start.area, 'End (%)': end.area,
      'Change (pp)': row.areaChange,
      ...(comparison && {
        'Comparison start (%)': start.baseline, 'Comparison end (%)': end.baseline,
        'Comparison change (pp)': row.baselineChange,
      }),
      'Progress (pp)': row.progress,
    };
  }), `cvdprevent-${area.AreaCode}-${window}`, [
    ['Source', 'CVDPREVENT, Persons, standard percentage indicators'],
    ['Area', area.AreaName],
    ['Comparison', comparison ?? 'None'],
    ['Progress', 'Change minus comparison change where applicable, reversed when lower is better'],
  ]);
}

export function PeriodReview({ indicators, area, period, comparison }: PeriodReviewProps) {
  const [window, setWindow] = useState<ReviewWindow>('year');
  const [group, setGroup] = useState(0);
  const [code, setCode] = useState('');
  const { rows, eligible } = useMemo(
    () => buildPeriodReview(indicators, period, window, comparison?.indicators),
    [indicators, period, window, comparison?.indicators],
  );
  const groups = [
    { label: comparison ? 'Less progress' : 'Declined', rows: rows.filter(r => r.progress < -COMPARISON_TOLERANCE) },
    { label: comparison ? 'More progress' : 'Improved', rows: rows.filter(r => r.progress > COMPARISON_TOLERANCE).reverse() },
    { label: 'Similar', rows: rows.filter(r => Math.abs(r.progress) <= COMPARISON_TOLERANCE) },
  ];
  const selectedGroup = groups.findIndex(g => g.rows.some(row => row.code === code));
  const active = selectedGroup >= 0 ? selectedGroup : groups[group].rows.length ? group : groups.findIndex(g => g.rows.length);
  const visible = groups[active]?.rows ?? [];
  const selected = visible.find(r => r.code === code) ?? visible[0];
  const first = selected?.points.at(window === 'year' ? -5 : -2);
  const max = Math.max(...rows.map(row => Math.abs(row.progress)), COMPARISON_TOLERANCE);

  return (
    <section aria-labelledby="review-title" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div>
          <h2 id="review-title" className="text-lg font-semibold text-nhs-dark-blue">
            {comparison ? `Progress compared with ${comparison.name}` : 'Change across England'}
          </h2>
          <p className="text-sm text-slate-600">
            {first && `${first.label} to ${selected.points.at(-1)!.label} · `}
            {rows.length} of {eligible} measures with matched results
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Compare with">
            {(['year', 'quarter'] as const).map(key => (
              <button key={key} type="button" aria-pressed={key === window}
                onClick={() => setWindow(key)}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-nhs-blue aria-pressed:shadow-sm">
                {key === 'year' ? 'Last year' : 'Last quarter'}
              </button>
            ))}
          </div>
          <button type="button" disabled={!rows.length} className="flex items-center gap-1 text-sm font-medium text-nhs-blue hover:underline disabled:opacity-40"
            onClick={() => exportReview(rows, area, window, comparison?.name)} aria-label="Download all matched results as CSV">
            <Download aria-hidden className="size-4" /> All results
          </button>
        </div>
      </div>
      {!selected ? (
        <p className="px-5 py-4 text-sm text-slate-600">
          No matched results for this {window}. New organisations may have only one reporting period.
        </p>
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="min-w-0 border-b border-slate-200 bg-slate-50/60 lg:border-r lg:border-b-0">
            <div className="flex border-b border-slate-200 text-xs font-medium sm:text-sm">
              {groups.map(({ label, rows }, i) => (
                <button key={label} type="button" aria-pressed={i === active} disabled={!rows.length}
                  onClick={() => { setGroup(i); setCode(''); }}
                  className="flex-1 border-b-2 border-transparent px-1 py-3 text-slate-600 hover:bg-slate-100 disabled:opacity-50 aria-pressed:border-nhs-blue aria-pressed:bg-white aria-pressed:text-nhs-blue">
                  {label} · {rows.length}
                </button>
              ))}
            </div>
            <p className="px-4 py-2.5 text-xs leading-5 text-slate-600">
              {comparison ? `Local change minus change in ${comparison.name}. ` : 'Change in the national result. '}
              We reverse the sign when lower is better.
            </p>
            <div key={`${active}-${window}`} className="max-h-52 overflow-y-auto border-t border-slate-200 lg:max-h-80">
              {visible.map(row => (
                <button key={row.code} type="button" aria-pressed={selected.code === row.code} onClick={() => setCode(row.code)}
                  className="group grid w-full grid-cols-[minmax(0,1fr)_5rem_1rem] items-center gap-2 border-b border-slate-100 bg-white px-4 py-3 text-left text-sm hover:bg-slate-50 focus-visible:outline-offset-[-3px] aria-pressed:bg-blue-50">
                  <span className="wrap-anywhere text-slate-800 group-aria-pressed:font-semibold group-aria-pressed:text-nhs-dark-blue">
                    {row.title}
                    <span className={cn('mt-1.5 block h-1 rounded-r', ['bg-rose-600', 'bg-teal-600', 'bg-slate-400'][active])}
                      style={{ width: `${100 * Math.abs(row.progress) / max}%` }} />
                  </span>
                  <span className="text-right font-semibold tabular-nums">{pp(row.progress)}</span>
                  <ChevronRight aria-hidden className="size-4 text-slate-400 group-aria-pressed:text-nhs-blue" />
                </button>
              ))}
            </div>
          </div>
          <ReviewDetail row={selected} name={getAreaDisplayName(area)} comparison={comparison?.name} window={window}
            indicator={indicators.find(item => item.IndicatorCode === selected.code)!}
            baseline={comparison?.indicators.find(item => item.IndicatorCode === selected.code)} period={period} />
        </div>
      )}
      <p className="border-t border-slate-200 px-4 py-2 text-xs leading-5 text-slate-600">
        Standard percentage measures with a reviewed direction, excluding prevalence. Similar means within {COMPARISON_TOLERANCE} percentage points (pp) of zero.
        These comparisons do not test statistical significance.
      </p>
    </section>
  );
}
