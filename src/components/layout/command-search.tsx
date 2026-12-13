'use client';

import { useState, useMemo, useCallback, type ComponentType } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  Kbd,
  LevelBadge,
  RowIcon,
  SearchEmptyState,
  SearchField,
  SearchFooterHints,
  SearchGroupLabel,
  SearchResultRow,
  SearchResultsSkeleton,
  useActiveResultScroll,
} from '@/components/ui/search-list';
import { BarChart3, Bot, List, Globe, LayoutDashboard, CornerDownLeft } from 'lucide-react';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { useOrganisation } from '@/providers/organisation-context';
import { useLatestTimePeriod } from '@/lib/hooks/use-time-periods';
import { useAllAreas } from '@/lib/hooks/use-areas';
import { useAreaIndicators } from '@/lib/hooks/use-area-indicators';
import { getAreaDisplayName } from '@/lib/api';
import { ENGLAND_DASHBOARD_HREF, SYSTEM_LEVEL_NAMES } from '@/lib/constants/geography';
import type { Area } from '@/lib/api/types';
import { findKnownParentArea, searchAreas } from '@/lib/utils/geography';

interface CommandSearchProps {
  onOpenChange: (open: boolean) => void;
}

interface SearchResult {
  id: string;
  type: 'page' | 'org' | 'indicator';
  title: string;
  subtitle?: string;
  badge?: string;
  icon?: ComponentType<{ className?: string }>;
  action: () => void;
}

const PAGES = [
  { id: 'dashboard', title: 'Dashboard', subtitle: 'Overview of all indicators', path: '/dashboard', icon: LayoutDashboard },
  { id: 'indicators', title: 'Indicators', subtitle: 'Browse and explore all indicators', path: '/indicators', icon: List },
  { id: 'benchmarks', title: 'Benchmarks', subtitle: 'Rank and compare areas across indicators', path: '/benchmarks', icon: BarChart3 },
  { id: 'skills', title: 'Ask AI', subtitle: 'Query data in ChatGPT or Claude', path: '/skills', icon: Bot },
  { id: 'england', title: 'England overview', subtitle: 'National-level data', path: '/dashboard', isEngland: true, icon: Globe },
];

export function CommandSearch({ onOpenChange }: CommandSearchProps) {
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const router = useRouter();
  const { organisation, setOrganisation } = useOrganisation();

  // Lazy-load area data (cached after first fetch)
  const { data: latestPeriod } = useLatestTimePeriod('standard');
  const { areasByLevel, isLoading: isLoadingAreas } = useAllAreas(latestPeriod?.TimePeriodID);

  const areaId = organisation?.AreaID ?? 1;
  const { data: standardIndicators, isLoading: loadingStandards } = useAreaIndicators(
    latestPeriod?.TimePeriodID,
    areaId
  );
  const { data: latestOutcomePeriod } = useLatestTimePeriod('outcome');
  const { data: outcomeIndicators, isLoading: loadingOutcomes } = useAreaIndicators(
    latestOutcomePeriod?.TimePeriodID,
    areaId
  );
  const allIndicators = useMemo(() => {
    if (!standardIndicators && !outcomeIndicators) return [];
    return [...(standardIndicators ?? []), ...(outcomeIndicators ?? [])];
  }, [standardIndicators, outcomeIndicators]);

  // Flatten all areas + build parent lookup
  const { allOrgs, parentLookup } = useMemo(() => {
    const orgs: Area[] = [];
    const lookup = new Map<number, Area>();
    for (const [, areaList] of areasByLevel) {
      for (const area of areaList) {
        orgs.push(area);
        lookup.set(area.AreaID, area);
      }
    }
    return { allOrgs: orgs, parentLookup: lookup };
  }, [areasByLevel]);

  const getParentName = useCallback((area: Area): string | undefined => {
    if (area.Parents?.length > 0) {
      const parent = findKnownParentArea(area, parentLookup);
      return parent ? getAreaDisplayName(parent) : undefined;
    }
    return undefined;
  }, [parentLookup]);

  // Build search results
  const results = useMemo((): SearchResult[] => {
    const q = query.toLowerCase().trim();
    const items: SearchResult[] = [];

    // Pages (always shown, filtered by query)
    const pageResults = PAGES.filter(
      (p) => !q || p.title.toLowerCase().includes(q) || p.subtitle?.toLowerCase().includes(q)
    );
    for (const page of pageResults) {
      items.push({
        id: `page-${page.id}`,
        type: 'page',
        title: page.title,
        subtitle: page.subtitle,
        icon: page.icon,
        action: () => {
          if (page.isEngland) {
            setOrganisation({
              AreaCode: 'E92000001',
              AreaID: 1,
              AreaName: 'England',
              Parents: [],
              SystemLevelID: 1,
              SystemLevelName: 'England',
            });
            router.push(ENGLAND_DASHBOARD_HREF);
          } else {
            router.push(page.path === '/dashboard' ? `/dashboard?area=${areaId}` : page.path);
          }
          onOpenChange(false);
        },
      });
    }

    // Organisations
    if (q.length >= 2) {
      const orgResults = searchAreas(allOrgs, parentLookup, q).slice(0, 20);

      for (const area of orgResults) {
        items.push({
          id: `org-${area.AreaID}`,
          type: 'org',
          title: getAreaDisplayName(area),
          subtitle: [getParentName(area), area.AreaCode].filter(Boolean).join(' · '),
          badge: SYSTEM_LEVEL_NAMES[area.SystemLevelID],
          action: () => {
            setOrganisation(area);
            router.push(`/dashboard?area=${area.AreaID}`);
            onOpenChange(false);
          },
        });
      }
    }

    if (q.length >= 2 && allIndicators.length > 0) {
      const indicatorResults = allIndicators
        .filter((ind) => {
          const code = ind.IndicatorCode.toLowerCase();
          const name = ind.IndicatorShortName.toLowerCase();
          return code.includes(q) || name.includes(q);
        })
        .slice(0, 10);

      for (const ind of indicatorResults) {
        items.push({
          id: `ind-${ind.IndicatorID}`,
          type: 'indicator',
          title: ind.IndicatorShortName.replace(/\s*\(CVDP\d+[A-Z]+\)/, '').trim(),
          subtitle: ind.IndicatorCode,
          action: () => {
            router.push(organisation
              ? `/dashboard/${ind.IndicatorID}?area=${organisation.AreaID}`
              : `/indicators/${ind.IndicatorID}`);
            onOpenChange(false);
          },
        });
      }
    }

    return items;
  }, [query, allOrgs, parentLookup, areaId, allIndicators, getParentName, setOrganisation, router, organisation, onOpenChange]);

  const listRef = useActiveResultScroll<HTMLDivElement>(results[highlightedIndex]?.id);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((i) => Math.max(0, Math.min(i + 1, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[highlightedIndex]) {
      e.preventDefault();
      results[highlightedIndex].action();
    }
  };

  // Group results by type for display
  const grouped = useMemo(() => {
    const pages = results.filter((r) => r.type === 'page');
    const orgs = results.filter((r) => r.type === 'org');
    const indicators = results.filter((r) => r.type === 'indicator');
    return { pages, orgs, indicators };
  }, [results]);

  // Map result to its global index
  const getGlobalIndex = (type: 'page' | 'org' | 'indicator', localIdx: number) => {
    if (type === 'page') return localIdx;
    if (type === 'org') return grouped.pages.length + localIdx;
    return grouped.pages.length + grouped.orgs.length + localIdx;
  };

  const renderItem = (result: SearchResult, globalIdx: number) => {
    const active = globalIdx === highlightedIndex;
    return (
      <SearchResultRow
        key={result.id}
        id={result.id}
        role="option"
        aria-selected={active}
        data-index={globalIdx}
        tabIndex={-1}
        active={active}
        onClick={result.action}
        onMouseEnter={() => setHighlightedIndex(globalIdx)}
        leading={
          result.type === 'org' ? (
            <LevelBadge active={active}>{result.badge ?? 'Area'}</LevelBadge>
          ) : (
            <RowIcon active={active} icon={result.icon ?? BarChart3} />
          )
        }
        title={result.title}
        subtitle={result.subtitle}
      />
    );
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="!max-w-2xl overflow-hidden rounded-2xl border-gray-200 p-0 gap-0">
        <VisuallyHidden><DialogTitle>Search</DialogTitle></VisuallyHidden>

        <div className="border-b border-gray-100">
          <SearchField
            autoFocus
            onKeyDown={handleKeyDown}
            role="combobox"
            aria-expanded={true}
            aria-controls="command-results"
            aria-activedescendant={results[highlightedIndex]?.id}
            className="pr-12 sm:pr-24"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlightedIndex(0);
            }}
            placeholder="Search organisations, indicators, pages…"
            aria-label="Search organisations, indicators, and pages"
            trailing={<Kbd className="mr-6">esc</Kbd>}
          />
        </div>

        {/* Results */}
        <div id="command-results" role="listbox" aria-label="Search results" ref={listRef} className="max-h-[60vh] overflow-y-auto pb-1">
          {(isLoadingAreas || loadingStandards || loadingOutcomes) && query.length >= 2 && !results.length ? (
            <SearchResultsSkeleton />
          ) : results.length === 0 && query.length >= 2 ? (
            <SearchEmptyState>No results for &ldquo;{query}&rdquo;</SearchEmptyState>
          ) : (
            <>
              {grouped.pages.length > 0 && (
                <div>
                  <SearchGroupLabel>Pages</SearchGroupLabel>
                  {grouped.pages.map((r, i) => renderItem(r, getGlobalIndex('page', i)))}
                </div>
              )}

              {grouped.orgs.length > 0 && (
                <div>
                  <SearchGroupLabel>Organisations</SearchGroupLabel>
                  {grouped.orgs.map((r, i) => renderItem(r, getGlobalIndex('org', i)))}
                </div>
              )}

              {grouped.indicators.length > 0 && (
                <div>
                  <SearchGroupLabel>Indicators</SearchGroupLabel>
                  {grouped.indicators.map((r, i) => renderItem(r, getGlobalIndex('indicator', i)))}
                </div>
              )}
            </>
          )}

          {/* Hint when no query */}
          {query.length < 2 && results.length <= PAGES.length && (
            <p className="px-4 py-3 text-center text-xs text-gray-500">
              Type at least 2 characters to search organisations and indicators
            </p>
          )}
        </div>

        <SearchFooterHints
          hints={[
            { keys: '↑↓', label: 'navigate' },
            { keys: <CornerDownLeft className="h-3 w-3" aria-hidden />, label: 'select' },
            { keys: 'esc', label: 'close' },
          ]}
        />
      </DialogContent>
    </Dialog>
  );
}
