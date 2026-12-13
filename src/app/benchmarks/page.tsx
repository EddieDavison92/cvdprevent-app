'use client';

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useQueries } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { benchmarkDirection, benchmarkScores, formatGap, selectedCodes, type ResultMatrix } from '@/lib/utils/benchmarks';
import { cleanIndicatorTitle } from '@/lib/seo';
import { useLatestTimePeriod } from '@/lib/hooks/use-time-periods';
import { useAreas } from '@/lib/hooks/use-areas';
import { useIndicators } from '@/lib/hooks/use-indicator-data';
import { getIndicatorData, getPersonsData } from '@/lib/api';
import { SYSTEM_LEVELS } from '@/lib/api/types';
import { getDashboardSections } from '@/lib/constants/indicator-sections';
import { COMPARISON_TOLERANCE } from '@/lib/constants/comparison';
import { SYSTEM_LEVEL_NAMES } from '@/lib/constants/geography';
import { formatValue } from '@/lib/utils/format';
import { ApiUnavailable } from '@/components/api-status-banner';
import { cn } from '@/lib/utils';
import { downloadCSV } from '@/lib/utils/csv';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, ExternalLink, Pin, Search } from 'lucide-react';

// Key indicators — one per section for the default view
const DEFAULT_INDICATOR_CODES = [
  'CVDP001HYP',  // Hypertension prevalence
  'CVDP005HYP',  // Undiagnosed hypertension
  'CVDP002AF',   // AF anticoagulation
  'CVDP007HYP',  // Hypertension treated to target
  'CVDP011CHOL', // CVD cholesterol monitoring
  'CVDP002MORT', // CVD mortality
];

const LEVEL_OPTIONS = [
  { id: SYSTEM_LEVELS.REGION, label: 'Regions' },
  { id: SYSTEM_LEVELS.ICB, label: 'ICBs' },
  { id: SYSTEM_LEVELS.SUB_ICB, label: 'Sub-ICBs' },
  { id: SYSTEM_LEVELS.PCN, label: 'PCNs' },
];

type SortConfig = { column: string; direction: 'asc' | 'desc' };

function cleanAreaName(name: string) {
  return name
    .replace(/^NHS /, '')
    .replace(/ Integrated Care Board$/, '')
    .replace(/ Primary Care Network$/, '')
    .replace(/ - [A-Z0-9]+$/, '');
}

export default function BenchmarksPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const isInitialMount = useRef(true);

  const [custom, setCustom] = useState(() => selectedCodes(searchParams.get('codes')));
  const [showGaps, setShowGaps] = useState(searchParams.get('view') === 'gaps');
  const [query, setQuery] = useState('');

  const [levelId, setLevelId] = useState<number>(() => {
    const v = searchParams.get('level');
    return LEVEL_OPTIONS.find(l => l.id === Number(v))?.id ?? SYSTEM_LEVELS.ICB;
  });
  const [parentAreaId, setParentAreaId] = useState<number | undefined>(() => {
    const v = searchParams.get('parent');
    return v ? parseInt(v, 10) : undefined;
  });
  const [compareToParent, setCompareToParent] = useState(() =>
    searchParams.get('compare') !== 'england'
  );
  const [sectionFilter, setSectionFilter] = useState<string | null>(
    () => searchParams.get('section') ?? null
  );
  const [sort, setSort] = useState<SortConfig>(() => {
    const col = searchParams.get('sort');
    const dir = searchParams.get('dir');
    return {
      column: col ?? 'score',
      direction: dir === 'asc' ? 'asc' : 'desc',
    };
  });
  const [selectedAreaCode, setSelectedAreaCode] = useState<string | null>(
    () => searchParams.get('area') ?? null
  );

  // Sync state back to URL (skip initial mount)
  const updateUrl = useCallback(() => {
    const params = new URLSearchParams();
    if (levelId !== SYSTEM_LEVELS.ICB) params.set('level', levelId.toString());
    if (parentAreaId) params.set('parent', parentAreaId.toString());
    if (custom.length) params.set('codes', custom.join(','));
    else if (sectionFilter) params.set('section', sectionFilter);
    if (showGaps) params.set('view', 'gaps');
    if (!compareToParent && parentAreaId) params.set('compare', 'england');
    if (sort.column !== 'score') params.set('sort', sort.column);
    if (sort.direction !== 'desc') params.set('dir', sort.direction);
    if (selectedAreaCode) params.set('area', selectedAreaCode);
    const qs = params.toString();
    router.replace(qs ? `/benchmarks?${qs}` : '/benchmarks', { scroll: false });
  }, [levelId, parentAreaId, sectionFilter, compareToParent, sort, selectedAreaCode, router, custom, showGaps]);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    updateUrl();
  }, [updateUrl]);

  // Determine time period (standard for most, outcome for mortality)
  const { data: standardPeriod, isError: isPeriodError, isLoading: loadingPeriods } = useLatestTimePeriod('standard');
  const { data: outcomePeriod } = useLatestTimePeriod('outcome');

  // Fetch indicator list to resolve codes → IDs
  const { data: indicatorList, isError: isIndError, isLoading: loadingList } = useIndicators(
    standardPeriod?.TimePeriodID,
    SYSTEM_LEVELS.ENGLAND
  );
  const { data: outcomeIndicatorList, isLoading: loadingOutcomes, isError: outcomeError } = useIndicators(
    outcomePeriod?.TimePeriodID,
    SYSTEM_LEVELS.ENGLAND
  );


  const allIndicators = useMemo(
    () => [...(indicatorList ?? []), ...(outcomeIndicatorList ?? [])],
    [indicatorList, outcomeIndicatorList],
  );
  const dashboardSections = useMemo(() => getDashboardSections(allIndicators), [allIndicators]);

  // Fetch parent-level areas for scoping
  const { data: regions, isLoading: loadingRegions, isError: regionsError } = useAreas(standardPeriod?.TimePeriodID, SYSTEM_LEVELS.REGION);
  const { data: icbs, isLoading: loadingIcbs, isError: icbsError } = useAreas(standardPeriod?.TimePeriodID, SYSTEM_LEVELS.ICB);
  const { data: subIcbs, isLoading: loadingSubs, isError: subsError } = useAreas(standardPeriod?.TimePeriodID, SYSTEM_LEVELS.SUB_ICB);

  // Determine which parent areas to show in the scope dropdown
  const parentOptions = useMemo(() => {
    if (levelId === SYSTEM_LEVELS.ICB) return regions ?? [];
    if (levelId === SYSTEM_LEVELS.SUB_ICB) return icbs ?? [];
    if (levelId === SYSTEM_LEVELS.PCN) return icbs ?? [];
    return [];
  }, [levelId, regions, icbs]);

  const parentLabel = levelId === SYSTEM_LEVELS.ICB ? 'Region' : 'ICB';

  // Resolve the selected parent's system level and area code
  const parentSystemLevel = levelId === SYSTEM_LEVELS.ICB ? SYSTEM_LEVELS.REGION
    : levelId === SYSTEM_LEVELS.SUB_ICB ? SYSTEM_LEVELS.ICB
    : levelId === SYSTEM_LEVELS.PCN ? SYSTEM_LEVELS.ICB
    : undefined;

  const selectedParent = parentOptions.find(a => a.AreaID === parentAreaId);
  const useParentBaseline = !!selectedParent && compareToParent;
  const baselineName = useParentBaseline && selectedParent
    ? cleanAreaName(selectedParent.AreaName)
    : 'England';

  // Fetch areas at selected level
  const { data: areas, isLoading: loadingAreas, isError: areaError } = useAreas(standardPeriod?.TimePeriodID, levelId);

  // Filter areas by parent scope
  const filteredAreas = useMemo(() => {
    if (!areas) return [];
    if (!parentAreaId) {
      // PCN requires scoping, others show all
      return levelId === SYSTEM_LEVELS.PCN ? [] : areas;
    }

    if (levelId === SYSTEM_LEVELS.PCN) {
      // PCN.Parents → Sub-ICB IDs, need to find Sub-ICBs under the selected ICB
      const subIcbIds = new Set(
        (subIcbs ?? []).filter(s => s.Parents?.includes(parentAreaId)).map(s => s.AreaID)
      );
      return areas.filter(a => a.Parents?.some(p => subIcbIds.has(p)));
    }

    // ICB/Sub-ICB: Parents directly contain the parent AreaID
    return areas.filter(a => a.Parents?.includes(parentAreaId));
  }, [areas, levelId, parentAreaId, subIcbs]);

  // Resolve indicator codes to objects with IDs + time periods
  const selectedIndicators = useMemo(() => {
    if (!indicatorList) return [];

    const codes = custom.length ? custom : sectionFilter
      ? dashboardSections.find(s => s.id === sectionFilter)?.indicatorCodes ?? []
      : DEFAULT_INDICATOR_CODES;

    return codes.flatMap(code => {
      const ind = allIndicators.find(i => i.IndicatorCode === code);
      const period = outcomeIndicatorList?.some(i => i.IndicatorCode === code) ? outcomePeriod : standardPeriod;
      if (!ind || !period) return [];
      return [{ ...ind, period, direction: benchmarkDirection(ind) }];
    });
  }, [indicatorList, allIndicators, dashboardSections, standardPeriod, outcomePeriod, outcomeIndicatorList, sectionFilter, custom]);


  const needsScope = levelId === SYSTEM_LEVELS.PCN && !parentAreaId;
  const referenceLevel = useParentBaseline && parentSystemLevel ? parentSystemLevel : SYSTEM_LEVELS.ENGLAND;
  const queriesFor = (level: number) => selectedIndicators.map(ind => {
    const periodId = ind.period.TimePeriodID;
    const personsOnly = level === SYSTEM_LEVELS.PCN || level === SYSTEM_LEVELS.SUB_ICB;
    return {
      queryKey: ['indicatorData', ind.IndicatorID, periodId, level, personsOnly],
      queryFn: () => getIndicatorData(ind.IndicatorID, periodId, level, personsOnly),
      enabled: !needsScope,
      staleTime: 10 * 60 * 1000,
      select: getPersonsData,
    };
  });
  const results = useQueries({ queries: queriesFor(levelId) });
  const references = useQueries({ queries: queriesFor(referenceLevel) });
  const requests = [...results, ...references];
  const loadingScope = levelId === SYSTEM_LEVELS.ICB ? loadingRegions : loadingIcbs || (levelId === SYSTEM_LEVELS.PCN && loadingSubs);
  const scopeError = levelId === SYSTEM_LEVELS.ICB ? regionsError : icbsError || (levelId === SYSTEM_LEVELS.PCN && subsError);
  const isLoading = loadingPeriods || loadingList || loadingOutcomes || loadingAreas || (!!parentAreaId && loadingScope) || requests.some(q => q.isLoading);
  const error = isPeriodError || isIndError || outcomeError || areaError || (!!parentSystemLevel && scopeError) || requests.some(q => q.isError);

  const matrix: ResultMatrix = new Map();
  const indicators = selectedIndicators.flatMap((ind, index) => {
    const rows = results[index].data;
    if (!rows?.length) return [];
    for (const row of rows) {
      if (!matrix.has(row.AreaCode)) matrix.set(row.AreaCode, new Map());
      matrix.get(row.AreaCode)!.set(ind.IndicatorID, row.Value);
    }
    const reference = references[index].data;
    const baseline = useParentBaseline
      ? reference?.find(row => row.AreaCode === selectedParent?.AreaCode)
      : reference?.[0];
    return [{ ...ind, baseline: baseline?.Value ?? null }];
  });
  const unavailable = (custom.length || selectedIndicators.length) - indicators.length;
  const scores = benchmarkScores(filteredAreas.map(a => a.AreaCode), indicators, matrix);
  const scoreCount = indicators.filter(ind => ind.direction).length;
  const activeColumn = indicators.some(ind => String(ind.IndicatorID) === sort.column)
    ? sort.column : sort.column === 'name' || !scores.size ? 'name' : 'score';
  const direction = activeColumn === sort.column ? sort.direction : activeColumn === 'name' ? 'asc' : 'desc';
  const sortValue = (code: string) => activeColumn === 'score'
    ? scores.get(code)?.value : matrix.get(code)?.get(Number(activeColumn));

  // Search affects visibility only. Scores always refer to the full peer group.
  const visible = filteredAreas.filter(area => [area.AreaName, area.AreaCode, area.AreaOdsCode ?? ''].some(
    value => value.toLowerCase().includes(query.trim().toLowerCase()),
  )).sort((a, b) => {
    const order = direction === 'asc' ? 1 : -1;
    const byName = a.AreaName.localeCompare(b.AreaName);
    if (activeColumn === 'name') return byName * order;
    const left = sortValue(a.AreaCode);
    const right = sortValue(b.AreaCode);
    if (left == null || right == null) return Number(left == null) - Number(right == null) || byName;
    return (left - right) * order || byName;
  });
  const pinned = filteredAreas.find(a => a.AreaCode === selectedAreaCode);
  const displayed = pinned ? [pinned, ...visible.filter(a => a !== pinned)] : visible;

  function ariaSort(column: string) {
    if (column !== activeColumn) return undefined;
    return direction === 'asc' ? 'ascending' as const : 'descending' as const;
  }

  function sortButton(column: string, label: string, ascending = false) {
    const active = column === activeColumn;
    const Icon = !active ? ArrowUpDown : direction === 'asc' ? ArrowUp : ArrowDown;
    return (
      <button type="button" className={cn('inline-flex items-center gap-1 text-left font-semibold hover:underline', active && 'text-nhs-blue')}
        onClick={() => setSort({ column, direction: (active ? direction === 'desc' : ascending) ? 'asc' : 'desc' })}>
        {label}<Icon aria-hidden className="size-3 shrink-0" />
      </button>
    );
  }

  function exportRows() {
    downloadCSV(displayed.map(area => {
      const score = scores.get(area.AreaCode);
      const result: Record<string, unknown> = {
        Area: cleanAreaName(area.AreaName), Code: area.AreaCode,
        Score: score ? Math.round(score.value) : null, 'Measures scored': score?.count ?? 0,
      };
      for (const ind of indicators) {
        const value = matrix.get(area.AreaCode)?.get(ind.IndicatorID);
        result[ind.IndicatorCode] = value;
        result[ind.IndicatorCode + ' gap'] = value == null || ind.baseline == null ? null : formatGap(value - ind.baseline);
      }
      return result;
    }), 'benchmarks-' + SYSTEM_LEVEL_NAMES[levelId], [
      ['Peer group', selectedParent?.AreaName ?? 'England'], ['Comparison', baselineName],
      ['Gaps', 'Area minus comparison, percentage points for percentages or original rate units'],
      ...indicators.map(ind => [ind.IndicatorCode, [cleanIndicatorTitle(ind.IndicatorShortName), ind.period.TimePeriodName,
        ind.FormatDisplayName, ind.baseline ?? 'unavailable'].join(' · ')] as [string, string]),
    ]);
  }

  const context = new URLSearchParams({ level: String(levelId) });
  if (parentAreaId) context.set('parent', String(parentAreaId));
  const picker = new URLSearchParams(context);
  if (custom.length) picker.set('codes', custom.join(','));

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1 bg-slate-50 p-4 sm:p-6">
        <div className="mx-auto max-w-[1440px] space-y-4">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-nhs-dark-blue">Benchmarks</h1>
              <p className="mt-1 text-sm text-slate-600">Compare areas on the same measures. Pin an area to keep it in view.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
              <Link className="rounded-lg border bg-white px-3 py-2 text-nhs-blue hover:bg-blue-50" href={`/indicators?${picker}`}>
                {custom.length ? 'Edit selection' : 'Choose indicators'}
              </Link>
              <button className="flex items-center gap-2 rounded-lg bg-nhs-blue px-3 py-2 text-white disabled:opacity-50" disabled={isLoading || !displayed.length || !indicators.length}
                onClick={exportRows}><Download aria-hidden className="size-4" />Export CSV</button>
            </div>
          </header>
          {error && <ApiUnavailable />}
          <div className="space-y-3 rounded-xl border bg-white p-3 shadow-sm sm:p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:flex-wrap sm:gap-3">
              <Select value={String(levelId)} onValueChange={v => { setLevelId(Number(v)); setParentAreaId(undefined); setSelectedAreaCode(null); setQuery(''); }}>
                <SelectTrigger className="w-full min-w-0 sm:w-36" aria-label="Geography level"><SelectValue /></SelectTrigger>
                <SelectContent>{LEVEL_OPTIONS.map(l => <SelectItem key={l.id} value={String(l.id)}>{l.label}</SelectItem>)}</SelectContent>
              </Select>
              {parentOptions.length > 0 && (
                <Select value={parentAreaId ? String(parentAreaId) : needsScope ? '' : 'all'}
                  onValueChange={v => { setParentAreaId(v === 'all' ? undefined : Number(v)); setSelectedAreaCode(null); setQuery(''); }}>
                  <SelectTrigger className="w-36 min-w-0 sm:w-64" aria-label="Parent scope"><SelectValue placeholder={`Select ${parentLabel}`} /></SelectTrigger>
                  <SelectContent>
                    {levelId !== SYSTEM_LEVELS.PCN && <SelectItem value="all">All {parentLabel}s</SelectItem>}
                    {[...parentOptions].sort((a, b) => a.AreaName.localeCompare(b.AreaName)).map(area =>
                      <SelectItem key={area.AreaID} value={String(area.AreaID)}>{cleanAreaName(area.AreaName)}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
              <label className="relative col-span-2 min-w-0 flex-1 sm:min-w-52">
                <Search aria-hidden className="absolute top-2.5 left-3 size-4 text-slate-500" />
                <input type="search" aria-label="Find an area" placeholder="Find an area or code" value={query}
                  onChange={e => setQuery(e.target.value)} className="h-9 w-full rounded-lg border pr-3 pl-9 text-sm" />
              </label>
              <div role="group" aria-label="Display" className="col-span-2 flex rounded-lg bg-slate-100 p-1 [&>button]:flex-1">
                {['Results', 'Gaps'].map((text, i) => (
                  <button key={text} aria-pressed={showGaps === Boolean(i)} onClick={() => setShowGaps(Boolean(i))}
                    className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-nhs-blue aria-pressed:shadow-sm">{text}</button>
                ))}
              </div>
            </div>
            <div className="flex gap-1 overflow-x-auto border-t pt-3 whitespace-nowrap sm:flex-wrap">
              {!!custom.length && <span className="rounded-lg bg-nhs-dark-blue px-3 py-2 text-xs font-medium text-white">Selected ({custom.length})</span>}
              {[{ id: '', name: 'Key indicators', color: '#003087' }, ...dashboardSections].map(s => (
                <button key={s.id} aria-pressed={!custom.length && (sectionFilter ?? '') === s.id}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 aria-pressed:bg-blue-50 aria-pressed:text-nhs-dark-blue"
                  onClick={() => { setCustom([]); setSectionFilter(s.id || null); setSort({ column: 'score', direction: 'desc' }); }}>
                  <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden />{s.name}
                </button>
              ))}
            </div>
          </div>
          {needsScope ? <p className="rounded-xl border border-dashed p-10 text-center">Select an ICB to see its PCNs.</p>
            : isLoading ? <div role="status" className="space-y-2"><p className="text-sm text-slate-600">Loading area results…</p><Skeleton className="h-80" /></div>
            : !indicators.length || !filteredAreas.length ? <p>No results available for this selection.</p> : (
            <section aria-label="Area comparisons" className="overflow-hidden rounded-xl border bg-white shadow-sm">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 text-xs text-slate-600">
                <span className="font-semibold text-slate-900">{displayed.length} of {filteredAreas.length} {LEVEL_OPTIONS.find(l => l.id === levelId)?.label}</span>
                <span>Compared with {baselineName}</span>
                {selectedParent && <button className="font-medium text-nhs-blue hover:underline" onClick={() => setCompareToParent(!compareToParent)}>
                  Use {compareToParent ? 'England' : cleanAreaName(selectedParent.AreaName)}
                </button>}
                {scoreCount > 0 && <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded bg-teal-50 px-2 py-1 text-teal-900">Favourable</span>
                  <span className="rounded bg-slate-100 px-2 py-1">Similar</span>
                  <span className="rounded bg-rose-50 px-2 py-1 text-rose-900">Unfavourable</span>
                </div>}
                <span className="ml-auto">{standardPeriod?.TimePeriodName} · Outcomes {outcomePeriod?.TimePeriodName}</span>
              </div>
              {unavailable > 0 && <p className="bg-amber-50 px-4 py-2 text-sm">{unavailable} unavailable at this level</p>}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-xs text-slate-600">
                <span className="sm:hidden">Swipe across for more measures</span>
                {showGaps && <span>Area minus comparison in percentage points (pp) or rate units.</span>}
                <details>
                  <summary className="cursor-pointer font-medium text-nhs-blue">How to read the table</summary>
                  <p className="mt-2 max-w-3xl leading-5">
                    Score is the mean percentile across available directional indicators in the full peer group. Higher is better.
                    Ties share a percentile. Each measure needs at least two results. Descriptive measures, including prevalence, are unscored.
                    Similar means within 0.5 display units of the comparison. Colour describes the result, not statistical significance.
                    A dash means there is no comparable value. Search keeps the same peer group and CSV includes the visible rows.
                  </p>
                </details>
                {pinned && <Link href={`/dashboard?area=${pinned.AreaID}`} className="font-medium text-nhs-blue hover:underline">Open {cleanAreaName(pinned.AreaName)} dashboard</Link>}
              </div>

              <div className="max-h-[68vh] overflow-auto border-t" tabIndex={0} role="region" aria-label="Scrollable benchmark results">
                <table className="w-full border-separate border-spacing-0 text-sm tabular-nums">
                  <thead className="sticky top-0 z-20 bg-slate-50 shadow-sm">
                    <tr className="align-bottom text-left text-xs text-slate-800">
                      <th scope="col" aria-sort={ariaSort('name')} className="sticky left-0 z-10 min-w-32 bg-slate-50 px-3 py-3 sm:min-w-56">{sortButton('name', 'Area', true)}</th>
                      {!!scores.size && <th scope="col" aria-sort={ariaSort('score')} className="px-2 py-3 text-center">{sortButton('score', 'Score')}</th>}
                      {indicators.map(ind => (
                        <th scope="col" aria-sort={ariaSort(String(ind.IndicatorID))} className="min-w-36 max-w-52 border-l px-3 py-3 font-normal" key={ind.IndicatorID}>
                          <Link href={`/indicators/${ind.IndicatorID}?${context}`} className="mb-2 inline-flex items-center gap-1 text-[11px] font-medium text-nhs-blue hover:underline">
                            {ind.IndicatorCode}<ExternalLink className="size-3" aria-hidden />
                          </Link>
                          <div>{sortButton(String(ind.IndicatorID), cleanIndicatorTitle(ind.IndicatorShortName), ind.direction === 'lower')}</div>
                          <p className="mt-1 text-[11px] text-slate-600">{ind.direction ? (ind.direction === 'lower' ? 'Lower' : 'Higher') + ' is better' : 'Descriptive'}</p>
                          {!ind.FormatDisplayName.includes('%') && <p className="text-[11px] text-slate-600">{ind.FormatDisplayName}</p>}
                        </th>
                      ))}
                    </tr>
                    <tr className="bg-nhs-dark-blue text-white">
                      <th scope="row" className="sticky left-0 max-w-56 bg-nhs-dark-blue px-3 py-2 text-left font-medium">{baselineName}</th>
                      {!!scores.size && <td className="text-center">—</td>}
                      {indicators.map(ind => <td key={ind.IndicatorID} className="px-3 py-2 text-right font-medium">
                        {ind.baseline == null ? '—' : formatValue(ind.baseline, ind.FormatDisplayName)}
                      </td>)}
                    </tr>
                    {pinned && renderRow(pinned)}
                  </thead>
                  <tbody>
                    {displayed.filter(area => area !== pinned).map(renderRow)}
                  </tbody>
                </table>
                {!visible.length && <p className="p-6 text-sm text-slate-600">{pinned ? 'No other areas match. Your pinned area is still shown.' : 'No matching areas.'} <button type="button" className="font-medium text-nhs-blue hover:underline" onClick={() => setQuery('')}>Clear search</button></p>}
              </div>
            </section>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );

  function renderRow(area: (typeof filteredAreas)[number]) {
    const score = scores.get(area.AreaCode);
    const selected = pinned === area;
    const name = cleanAreaName(area.AreaName);
    return (
      <tr key={area.AreaCode} className={cn('group', selected && '[&>*]:border-b-2 [&>*]:border-nhs-blue')}>
        <th scope="row" className={cn('sticky left-0 z-10 max-w-64 border-b text-left font-medium', selected ? 'bg-blue-50 text-nhs-blue' : 'bg-white group-hover:bg-slate-50')}>
          <button type="button" aria-pressed={selected} aria-label={`${selected ? 'Unpin' : 'Pin'} ${name}`} onClick={() => setSelectedAreaCode(selected ? null : area.AreaCode)}
            className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs sm:text-sm">
            <Pin aria-hidden className={cn('size-3.5 shrink-0 text-slate-400 group-hover:text-nhs-blue', selected && 'fill-current text-nhs-blue')} />
            {name}
          </button>
        </th>
        {!!scores.size && <td className="border-b bg-white px-2 py-2 text-center">
          {score ? <span title={`Based on ${score.count} of ${scoreCount} measures`} className="font-semibold text-slate-800">
            {Math.round(score.value)}
            {score.count < scoreCount && <small className="block font-normal text-slate-600">{score.count}/{scoreCount}</small>}
          </span> : '—'}
        </td>}
        {indicators.map(ind => {
          const value = matrix.get(area.AreaCode)?.get(ind.IndicatorID);
          const gap = value == null || ind.baseline == null ? null : value - ind.baseline;
          const favourable = gap != null && (ind.direction === 'lower' ? gap < 0 : gap > 0);
          const status = gap == null || !ind.direction ? null : Math.abs(gap) <= COMPARISON_TOLERANCE ? 'Similar' : favourable ? 'Favourable' : 'Unfavourable';
          const difference = gap == null ? '—' : formatGap(gap) + (ind.FormatDisplayName.includes('%') ? ' pp' : '');
          const result = value == null ? '—' : formatValue(value, ind.FormatDisplayName);
          return (
            <td key={ind.IndicatorID} title={`${name} · ${result} · Gap ${difference}`} className={cn(
              'border-b border-l px-3 py-2 text-right group-hover:brightness-95',
              !status ? 'bg-white' : status === 'Similar' ? 'bg-slate-50' : favourable ? 'bg-teal-50 text-teal-900' : 'bg-rose-50 text-rose-900',
            )}>
              {showGaps ? difference : result}
              {status && <span className="sr-only"> {status}</span>}
            </td>
          );
        })}
      </tr>
    );
  }
}
