'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, ChevronRight, Search, X } from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiUnavailable } from '@/components/api-status-banner';
import { TrendSparkline } from '@/components/charts/trend-sparkline';
import { useLatestTimePeriod } from '@/lib/hooks/use-time-periods';
import { useIndicators } from '@/lib/hooks/use-indicator-data';
import { useAreaIndicators, getPersonsData } from '@/lib/hooks/use-area-indicators';
import { getDashboardSections } from '@/lib/constants/indicator-sections';
import { ENGLAND_AREA_ID } from '@/lib/constants/geography';
import { SYSTEM_LEVELS } from '@/lib/api/types';
import { cleanIndicatorTitle } from '@/lib/seo';
import { extractCondition, formatValue, getConditionDisplayName } from '@/lib/utils/format';
import { benchmarkDirection, formatGap, MAX_COMPARISONS, selectedCodes } from '@/lib/utils/benchmarks';
import { monthIndex, reviewQuarters } from '@/lib/utils/period-review';
import { cn } from '@/lib/utils';

export default function IndicatorsIndexPage() {
  const params = useSearchParams();
  const [condition, setCondition] = useState('');
  const [stage, setStage] = useState('');
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState(() => selectedCodes(params.get('codes')));
  const standard = useLatestTimePeriod('standard');
  const outcome = useLatestTimePeriod('outcome');
  const standardList = useIndicators(standard.data?.TimePeriodID, SYSTEM_LEVELS.ENGLAND);
  const outcomeList = useIndicators(outcome.data?.TimePeriodID, SYSTEM_LEVELS.ENGLAND);
  const standardResults = useAreaIndicators(standard.data?.TimePeriodID, ENGLAND_AREA_ID);
  const outcomeResults = useAreaIndicators(outcome.data?.TimePeriodID, ENGLAND_AREA_ID);
  const error = [standard, outcome, standardList, outcomeList, standardResults, outcomeResults].some(q => q.isError);
  const loading = standard.isLoading || standardList.isLoading || outcomeList.isLoading;

  // Keep the catalogue searchable while the larger results requests are in flight.
  const items = useMemo(() => {
    const datasets = [
      { list: standardList.data, period: standard.data, results: standardResults.data },
      { list: outcomeList.data, period: outcome.data, results: outcomeResults.data },
    ];
    return datasets.flatMap(({ list, results, period }) => {
      if (!period) return [];
      const quarters = reviewQuarters(period);
      return (list ?? results ?? []).map(indicator => {
        const record = results?.find(r => r.IndicatorCode === indicator.IndicatorCode);
        const persons = record && getPersonsData(record);
        const value = persons?.Data.Value ?? null;
        const history = new Map(persons?.TimeSeries.map(p => [monthIndex(p.EndDate), p.Value]));
        const values = quarters.map(q => history.get(q.month) ?? null);
        values[values.length - 1] = value;
        const year = values.at(-5);
        const change = value == null || year == null ? null : Number((value - year).toFixed(6));
        const title = cleanIndicatorTitle(indicator.IndicatorShortName);
        const condition = extractCondition(title);
        const search = [title, indicator.IndicatorName, indicator.IndicatorCode, getConditionDisplayName(condition)].join(' ').toLowerCase();
        return { indicator, condition, title, search, value, change, values, code: indicator.IndicatorCode };
      });
    });
  }, [standardList.data, outcomeList.data, standardResults.data, outcomeResults.data, standard.data, outcome.data]);

  const stages = getDashboardSections(items.map(item => item.indicator));
  const conditions = [...new Set(items.map(item => item.condition))].sort();
  const matches = items.filter(item => (!condition || condition === item.condition)
    && query.toLowerCase().trim().split(/\s+/).every(word => item.search.includes(word)));
  const sections = stages.map(s => ({
    ...s, items: matches.filter(item => s.indicatorCodes.includes(item.code)),
  }));
  const visible = sections.filter(s => s.items.length && (!stage || s.id === stage));
  const count = visible.reduce((n, s) => n + s.items.length, 0);
  const context = new URLSearchParams();
  for (const key of ['level', 'parent']) {
    const value = params.get(key);
    if (value) context.set(key, value);
  }
  const benchmark = new URLSearchParams(context);
  benchmark.set('codes', selection.join(','));
  const toggle = (code: string) => setSelection(prev => prev.includes(code)
    ? prev.filter(c => c !== code) : [...prev, code].slice(0, MAX_COMPARISONS));

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1 bg-slate-50 px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-7xl space-y-5">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-nhs-dark-blue">Indicators</h1>
              <p className="mt-1 text-sm text-slate-600">Explore national results or select up to {MAX_COMPARISONS} measures to compare areas.</p>
            </div>
            <div className="text-xs leading-5 text-slate-600">
              {standard.data && <p>Standard · {standard.data.TimePeriodName}</p>}
              {outcome.data && <p>Outcomes · {outcome.data.TimePeriodName}</p>}
            </div>
          </header>
          {error && <ApiUnavailable />}
          <div className="grid grid-cols-2 gap-2 rounded-xl border bg-white p-3 shadow-sm sm:grid-cols-[1fr_12rem_12rem] lg:grid-cols-[1fr_16rem]">
            <label className="relative col-span-2 sm:col-span-1">
              <Search aria-hidden className="absolute top-3 left-3 size-4 text-slate-500" />
              <input type="search" aria-label="Search indicators" placeholder="Search by name, condition or code" value={query} onChange={e => setQuery(e.target.value)}
                className="h-10 w-full rounded-lg border bg-slate-50 pr-3 pl-9 text-sm focus:outline-nhs-blue" />
            </label>
            <select aria-label="Condition" value={condition} onChange={e => setCondition(e.target.value)}
              className="h-10 min-w-0 rounded-lg border px-2 text-sm">
              <option value="">All conditions</option>
              {conditions.map(c => <option key={c} value={c}>{getConditionDisplayName(c)}</option>)}
            </select>
            <select aria-label="Pathway stage" value={stage} onChange={e => setStage(e.target.value)}
              className="h-10 min-w-0 rounded-lg border px-2 text-sm lg:hidden">
              <option value="">All stages</option>
              {sections.map(s => <option key={s.id} value={s.id}>{s.name} ({s.items.length})</option>)}
            </select>
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]">
            <aside className="sticky top-20 hidden space-y-4 lg:block">
              <div className="rounded-xl border bg-white p-2">
                <h2 className="px-3 py-2 text-xs font-semibold text-slate-600">Pathway stage</h2>
                <div className="flex flex-wrap gap-1 lg:block">
                  {[{ id: '', name: 'All stages', items: matches, color: '#003087' }, ...sections].map(s => (
                    <button key={s.id} type="button" aria-pressed={stage === s.id} onClick={() => setStage(s.id)}
                      className="flex items-center gap-2 rounded-lg px-2 py-2 text-xs text-slate-700 hover:bg-slate-50 aria-pressed:bg-blue-50 aria-pressed:font-semibold aria-pressed:text-nhs-dark-blue lg:w-full lg:px-3 lg:py-3 lg:text-sm">
                      <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden />
                      {s.name}<span className="ml-auto tabular-nums">{s.items.length}</span>
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs leading-5 text-slate-600">Each line shows up to two years on its own scale. Change compares the same quarter last year. pp = percentage points.</p>
            </aside>
            <div className="min-w-0 space-y-5 pb-20">
              {loading && !items.length ? <Skeleton className="h-72 w-full" /> : (
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span aria-live="polite">{count} of {items.length} indicators</span>
                  {(query || condition || stage) && <button className="font-medium text-nhs-blue" onClick={() => { setQuery(''); setStage(''); setCondition(''); }}>Clear filters</button>}
                </div>
              )}
              {!loading && !count && !error && <p className="rounded-xl border bg-white p-6">No matching indicators. Try another term or clear filters.</p>}
              <p className="text-xs text-slate-600 lg:hidden">Annual change in percentage points (pp) or rate units.</p>
              {visible.map(s => (
                <section key={s.id} className="overflow-hidden rounded-xl border bg-white shadow-sm">
                  <div className="grid grid-cols-[1fr_6rem_1rem] items-center gap-2 border-b bg-slate-100/75 px-4 py-3 text-right text-xs text-slate-600 sm:grid-cols-[1fr_6rem_6rem_7rem_1rem]">
                    <h2 className="text-left text-base font-semibold text-nhs-dark-blue">{s.name}</h2>
                    <span className="hidden text-center sm:block">Trend</span><span>England</span>
                    <span className="hidden sm:block">Year change</span>
                  </div>
                  <ul className="divide-y">
                    {s.items.map(({ indicator, title, value, change, values, code }) => {
                      const direction = benchmarkDirection(indicator);
                      const format = indicator.FormatDisplayName;
                      const unit = format.includes('%') ? ' pp' : '';
                      const checked = selection.includes(code);
                      const trend = change === null || !direction || change === 0 ? 'text-slate-600'
                        : (change > 0) === (direction === 'higher') ? 'text-teal-800' : 'text-rose-800';
                      const delta = <span className={cn('text-xs font-medium tabular-nums sm:text-sm', trend)}>
                        {change == null ? '—' : formatGap(change) + unit}
                      </span>;
                      return (
                        <li key={code} className={cn('flex items-center hover:bg-slate-50', checked && 'bg-blue-50')}>
                          <label className="grid size-11 shrink-0 place-items-center">
                            <input type="checkbox" aria-label={`Compare ${title}`} checked={checked} disabled={!checked && selection.length >= MAX_COMPARISONS}
                              onChange={() => toggle(code)} className="size-4 accent-nhs-blue" />
                          </label>
                          <Link href={`/indicators/${indicator.IndicatorID}${context.size ? '?' + context : ''}`}
                            className="grid flex-1 grid-cols-[minmax(0,1fr)_6rem_1rem] items-center gap-2 py-3 pr-4 text-right sm:grid-cols-[minmax(0,1fr)_6rem_6rem_7rem_1rem]">
                            <div className="text-left">
                              <p className="text-sm font-medium text-slate-900">{title}</p>
                              <p className="mt-1 text-xs text-slate-500">{code} · {direction ? (direction === 'higher' ? 'Higher' : 'Lower') + ' is better' : 'Descriptive'}{!unit && ` · ${format}`}</p>
                            </div>
                            <div className="hidden justify-center sm:flex">
                              {values.every(v => v !== null) ? <TrendSparkline values={values} color="#005eb8" /> : <span className="text-xs text-slate-500">—</span>}
                            </div>
                            <div className="text-sm font-semibold tabular-nums text-slate-900">
                              {value != null ? formatValue(value, format) : (s.id === 'outcomes' ? outcomeResults : standardResults).isLoading ? '…' : '—'}
                              <div className="sm:hidden"><span className="sr-only">Year change </span>{delta}</div>
                            </div>
                            <div className="hidden sm:block">{delta}</div>
                            <ChevronRight className="size-4 text-slate-400" aria-hidden />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </div>
          {selection.length > 0 && (
            <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-xl bg-nhs-dark-blue p-3 text-sm text-white shadow-xl">
              <span aria-live="polite">{selection.length} of {MAX_COMPARISONS} selected</span>
              {selection.map(code => (
                <button key={code} onClick={() => toggle(code)} aria-label={`Remove ${code}`} className="hidden items-center gap-1 rounded bg-white/15 px-2 py-1 text-xs lg:flex">
                  {code} <X className="size-3" aria-hidden />
                </button>
              ))}
              <button className="ml-auto px-2 text-xs underline" onClick={() => setSelection([])}>Clear</button>
              <Link href={`/benchmarks?${benchmark}`} className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 font-semibold text-nhs-dark-blue">Compare areas <ArrowRight className="size-4" aria-hidden /></Link>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
