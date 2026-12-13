'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft } from 'lucide-react';
import { IndicatorUnavailable } from '@/components/indicator-detail/indicator-unavailable';
import { Footer } from '@/components/layout/footer';
import { Header } from '@/components/layout/header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { CSVButton } from '@/components/charts';
import { downloadCSV, type CSVMetadata } from '@/lib/utils/csv';

// Leaflet requires browser APIs, so dynamic import with SSR disabled
function cleanIndicatorTitle(name: string) {
  return name.replace(/\s*\(CVDP?\d+[A-Z]*\)\s*$/i, '').trim();
}

const ChoroplethMap = dynamic(
  () => import('@/components/charts/choropleth-map').then((m) => m.ChoroplethMap),
  { ssr: false, loading: () => <div className="flex h-[400px] items-center justify-center text-gray-600">Loading map...</div> }
);
import {
  IndicatorNav,
  HeroSection,
  TrendSection,
  PeerSection,
  DemographicsGrid,
  PopulationProfile,
  PolarityBadge,
  PeerPositionCard,
  TargetCard,
} from '@/components/indicator-detail';
import { BaselineSelector } from '@/components/dashboard';
import { useOrganisation } from '@/providers/organisation-context';
import { useLatestTimePeriod } from '@/lib/hooks/use-time-periods';
import { useAreaIndicators, getPersonsData, useSiblingData, useChildAreas, useChildData, useMetricTimeSeries } from '@/lib/hooks/use-area-indicators';
import { useIndicatorData } from '@/lib/hooks/use-indicator-data';
import { useAllAreas } from '@/lib/hooks/use-areas';
import { SYSTEM_LEVELS, type Area, type IndicatorRawData, type IndicatorWithData } from '@/lib/api/types';
import { SYSTEM_LEVEL_NAMES } from '@/lib/constants/geography';
import { findSectionForIndicator, isLowerBetterIndicator } from '@/lib/constants/indicator-sections';
import { findKnownParentArea } from '@/lib/utils/geography';
import { formatTimePeriod, formatValue } from '@/lib/utils/format';
import { buildUrl } from '@/lib/utils/url';

// Convert new data format to IndicatorRawData for components
function convertCategoryToRawData(
  indicator: IndicatorWithData,
  category: IndicatorWithData['Categories'][0],
  areaCode: string = ''
): IndicatorRawData {
  return {
    IndicatorID: indicator.IndicatorID,
    AreaCode: areaCode,
    AreaName: '',
    TimePeriodID: category.Data.TimePeriodID,
    TimePeriodName: '',
    MetricCategoryTypeName: category.MetricCategoryTypeName,
    MetricCategoryName: category.MetricCategoryName,
    CategoryAttribute: category.CategoryAttribute,
    Numerator: category.Data.Numerator,
    Denominator: category.Data.Denominator,
    Value: category.Data.Value,
    LowerCI: category.Data.LowerConfidenceLimit,
    UpperCI: category.Data.UpperConfidenceLimit,
    ComparedToEnglandValue: null,
    ComparedToEnglandID: null,
    ValueNote: category.Data.ValueNote,
  };
}

export default function IndicatorDetailPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const routeIndicatorId = Number(params.id);
  const [selectedIndicatorId, setSelectedIndicatorId] = useState(routeIndicatorId);

  const { organisation, levelId, isEngland, isLoading: isLoadingOrg, baseline } = useOrganisation();

  useEffect(() => {
    // Keep local selection in step with the route after a full navigation.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync from the URL, not a render cascade
    setSelectedIndicatorId(routeIndicatorId);
  }, [routeIndicatorId]);

  useEffect(() => {
    const handlePopState = () => {
      const match = window.location.pathname.match(/\/dashboard\/(\d+)/);
      if (!match) return;
      const nextId = Number.parseInt(match[1], 10);
      if (!Number.isNaN(nextId)) {
        setSelectedIndicatorId(nextId);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Get clean baseline name for display
  const baselineName = useMemo(() => {
    if (baseline.SystemLevelID === 1) return 'England';
    return baseline.AreaName
      .replace(/^NHS /, '')
      .replace(/ Integrated Care Board$/, '')
      .replace(/ Primary Care Network$/, '');
  }, [baseline]);

  // Get latest time periods for both standard and outcome indicators
  const { data: latestStandardPeriod, isPending: loadingPeriods, isError: periodError } = useLatestTimePeriod('standard');
  const { data: latestOutcomePeriod } = useLatestTimePeriod('outcome');

  // Fetch standard indicators
  const { data: standardIndicators, isLoading: isLoadingStandard, isError: standardError } = useAreaIndicators(
    latestStandardPeriod?.TimePeriodID,
    organisation?.AreaID
  );

  // Fetch outcome indicators (different time period)
  const { data: outcomeIndicators, isLoading: isLoadingOutcome, isError: outcomeError } = useAreaIndicators(
    latestOutcomePeriod?.TimePeriodID,
    organisation?.AreaID
  );

  // Merge both sets
  const areaIndicators = useMemo(() => {
    if (!standardIndicators && !outcomeIndicators) return undefined;
    return [...(standardIndicators ?? []), ...(outcomeIndicators ?? [])];
  }, [standardIndicators, outcomeIndicators]);
  const isLoadingArea = isLoadingStandard || isLoadingOutcome;

  // Fetch baseline data for comparison
  const shouldFetchBaseline = !isEngland && organisation?.AreaID !== baseline.AreaID;
  const { data: baselineStandardIndicators, isLoading: isLoadingBaselineStd } = useAreaIndicators(
    latestStandardPeriod?.TimePeriodID,
    shouldFetchBaseline ? baseline.AreaID : undefined
  );
  const { data: baselineOutcomeIndicators, isLoading: isLoadingBaselineOut } = useAreaIndicators(
    latestOutcomePeriod?.TimePeriodID,
    shouldFetchBaseline ? baseline.AreaID : undefined
  );
  const baselineIndicators = useMemo(() => {
    if (!baselineStandardIndicators && !baselineOutcomeIndicators) return undefined;
    return [...(baselineStandardIndicators ?? []), ...(baselineOutcomeIndicators ?? [])];
  }, [baselineStandardIndicators, baselineOutcomeIndicators]);
  const isLoadingBaseline = isLoadingBaselineStd || isLoadingBaselineOut;

  // Determine which time period this indicator uses
  const latestPeriod = useMemo(() => {
    const ind = areaIndicators?.find((i) => i.IndicatorID === selectedIndicatorId);
    if (!ind) return latestStandardPeriod; // default to standard while loading
    return ind.IndicatorTypeName === 'Outcome' ? latestOutcomePeriod : latestStandardPeriod;
  }, [areaIndicators, selectedIndicatorId, latestStandardPeriod, latestOutcomePeriod]);

  // Always fetch England data for reference lines (cached by React Query)
  const { data: englandIndicators } = useAreaIndicators(
    latestPeriod?.TimePeriodID,
    !isEngland ? 1 : undefined
  );

  // Get all areas for parent name lookup and to find organisation with correct Parents
  const { areasByLevel, isLoading: isLoadingAreas } = useAllAreas(latestPeriod?.TimePeriodID);

  // Find the current indicator from cached data
  const indicator = useMemo(() => {
    return areaIndicators?.find((ind) => ind.IndicatorID === selectedIndicatorId);
  }, [areaIndicators, selectedIndicatorId]);

  const baselineIndicator = useMemo(() => {
    return baselineIndicators?.find((ind) => ind.IndicatorID === selectedIndicatorId);
  }, [baselineIndicators, selectedIndicatorId]);

  const indicatorSection = indicator
    ? findSectionForIndicator(indicator.IndicatorCode, indicator)
    : undefined;
  const lowerIsBetter = indicator ? isLowerBetterIndicator(indicator.IndicatorCode, indicator) : false;


  // Get the metricID for Persons (needed for siblingData)
  const personsMetricId = useMemo(() => {
    const persons = indicator ? getPersonsData(indicator) : undefined;
    return persons?.MetricID;
  }, [indicator]);

  const { data: metricTimeSeries } = useMetricTimeSeries(
    personsMetricId,
    organisation?.AreaID,
  );

  // Fetch peer/sibling data for comparison (only if not England)
  const { data: siblingData, isLoading: isLoadingSiblings } = useSiblingData(
    latestPeriod?.TimePeriodID,
    organisation?.AreaID,
    isEngland ? undefined : personsMetricId
  );

  // Fetch child areas (e.g., PCNs within a Sub-ICB)
  const { data: childAreas } = useChildAreas(
    isEngland ? undefined : organisation?.AreaID,
    latestPeriod?.TimePeriodID
  );

  // Fetch child data using the dedicated childData endpoint
  const { data: childData, isLoading: isLoadingChildren } = useChildData(
    latestPeriod?.TimePeriodID,
    isEngland ? undefined : organisation?.AreaID,
    personsMetricId
  );

  // Build indicator list for nav (from cached data)
  const indicators = useMemo(() => {
    return areaIndicators?.map((ind) => ({
      IndicatorID: ind.IndicatorID,
      IndicatorCode: ind.IndicatorCode,
      IndicatorName: ind.IndicatorName,
      IndicatorShortName: ind.IndicatorShortName,
      IndicatorOrder: ind.IndicatorOrder,
      FormatDisplayName: ind.FormatDisplayName,
      IndicatorFormatID: ind.IndicatorFormatID,
      AxisCharacter: ind.AxisCharacter,
      DataUpdateInterval: null,
      IndicatorStatus: null,
      HighestPriorityNotificationType: null,
      NotificationCount: 0,
    })).sort((a, b) => a.IndicatorOrder - b.IndicatorOrder);
  }, [areaIndicators]);

  // Build nav data map
  const navDataByIndicator = useMemo(() => {
    const map = new Map<number, IndicatorRawData>();
    areaIndicators?.forEach((ind) => {
      const persons = getPersonsData(ind);
      if (persons) {
        map.set(ind.IndicatorID, convertCategoryToRawData(ind, persons, organisation?.AreaCode));
      }
    });
    return map;
  }, [areaIndicators, organisation]);

  // Extract data for the current indicator
  const { areaData, baselineData, previousData, areaTrendData, baselineTrendData, areaAllData, baselineAllData } = useMemo(() => {
    if (!indicator) {
      return {
        areaData: undefined,
        baselineData: undefined,
        previousData: undefined,
        areaTrendData: [],
        baselineTrendData: [],
        areaAllData: [],
        baselineAllData: [],
      };
    }

    const persons = getPersonsData(indicator);
    const areaData = persons ? convertCategoryToRawData(indicator, persons, organisation?.AreaCode) : undefined;

    // Previous data from time series
    let previousData: IndicatorRawData | undefined;
    if (persons?.TimeSeries && persons.TimeSeries.length >= 2) {
      const prevPoint = persons.TimeSeries[persons.TimeSeries.length - 2];
      if (prevPoint && areaData) {
        previousData = { ...areaData, Value: prevPoint.Value, TimePeriodID: prevPoint.TimePeriodID };
      }
    }

    // Trend data from time series - sort by EndDate for chronological order
    const areaTrendData = persons?.TimeSeries
      ?.slice()
      .sort((a, b) => new Date(a.EndDate).getTime() - new Date(b.EndDate).getTime())
      .map((point) => ({
        period: formatTimePeriod(point.TimePeriodName),
        value: point.Value,
      })) ?? [];

    // Baseline data
    const baselinePersons = baselineIndicator ? getPersonsData(baselineIndicator) : undefined;
    const baselineData = baselinePersons ? convertCategoryToRawData(baselineIndicator!, baselinePersons, baseline.AreaCode) : undefined;
    const baselineTrendData = baselinePersons?.TimeSeries
      ?.slice()
      .sort((a, b) => new Date(a.EndDate).getTime() - new Date(b.EndDate).getTime())
      .map((point) => ({
        period: formatTimePeriod(point.TimePeriodName),
        value: point.Value,
      })) ?? [];

    // All demographic data for the area
    const areaAllData = indicator.Categories.map((cat) => convertCategoryToRawData(indicator, cat, organisation?.AreaCode));
    const baselineAllData = baselineIndicator?.Categories.map((cat) => convertCategoryToRawData(baselineIndicator, cat, baseline.AreaCode)) ?? [];

    return { areaData, baselineData, previousData, areaTrendData, baselineTrendData, areaAllData, baselineAllData };
  }, [indicator, baselineIndicator, organisation, baseline]);

  // Convert sibling data to peer format for PeerSection
  const { peers, peerData } = useMemo(() => {
    if (!siblingData?.Data) return { peers: [], peerData: [] };

    const peers = siblingData.Data.map((item) => ({
      AreaCode: item.AreaCode,
      AreaID: item.AreaID,
      AreaName: item.AreaName,
      Parents: [],
      SystemLevelID: item.SystemLevelID,
      SystemLevelName: item.SystemLevelName,
    }));

    const peerData: IndicatorRawData[] = siblingData.Data.map((item) => ({
      IndicatorID: siblingData.IndicatorID,
      AreaCode: item.AreaCode,
      AreaName: item.AreaName,
      TimePeriodID: item.TimePeriodID,
      TimePeriodName: item.TimePeriodName,
      MetricCategoryTypeName: siblingData.MetricCategoryTypeName,
      MetricCategoryName: siblingData.MetricCategoryName,
      Numerator: item.Numerator,
      Denominator: item.Denominator,
      Value: item.Value,
      LowerCI: item.LowerConfidenceLimit,
      UpperCI: item.UpperConfidenceLimit,
      ComparedToEnglandValue: null,
      ComparedToEnglandID: null,
    }));

    return { peers, peerData };
  }, [siblingData]);

  // Convert child data to the same format
  // Use childAreas (from /area/{id}/details) for area info with correct SystemLevelID
  // Match with childData for actual values
  const { children, childrenData } = useMemo(() => {
    // Use childAreas as the source of truth for child areas
    if (!childAreas || childAreas.length === 0) return { children: [], childrenData: [] };

    const children = childAreas.map((area) => ({
      AreaCode: area.AreaCode,
      AreaID: area.AreaID,
      AreaName: area.AreaName,
      Parents: [],
      SystemLevelID: area.SystemLevelID,
      SystemLevelName: '',
    }));

    // Match childData values with childAreas
    const childrenData: IndicatorRawData[] = [];
    if (childData?.Data) {
      for (const area of childAreas) {
        const dataItem = childData.Data.find((d) => d.AreaCode === area.AreaCode);
        if (dataItem) {
          childrenData.push({
            IndicatorID: childData.IndicatorID,
            AreaCode: area.AreaCode,
            AreaName: area.AreaName,
            TimePeriodID: dataItem.TimePeriodID,
            TimePeriodName: dataItem.TimePeriodName,
            MetricCategoryTypeName: childData.MetricCategoryTypeName,
            MetricCategoryName: childData.MetricCategoryName,
            Numerator: dataItem.Numerator,
            Denominator: dataItem.Denominator,
            Value: dataItem.Value,
            LowerCI: dataItem.LowerConfidenceLimit,
            UpperCI: dataItem.UpperConfidenceLimit,
            ComparedToEnglandValue: null,
            ComparedToEnglandID: null,
          });
        }
      }
    }

    return { children, childrenData };
  }, [childAreas, childData]);

  // Fetch national comparison data at the area's own level, Persons only
  // (one row per area, so PCN level stays small). ICB data when viewing England (for map)
  const nationalLevelId = isEngland ? SYSTEM_LEVELS.ICB : levelId;
  const { data: nationalRawData, isLoading: isLoadingNational } = useIndicatorData(
    selectedIndicatorId,
    latestPeriod?.TimePeriodID,
    nationalLevelId ?? undefined,
    true
  );

  // Convert national raw data to peer format.
  // nationalLevelId guard: when the fetch is disabled (PCN), placeholderData
  // can still surface rows from a previously viewed level
  const { nationalAreas, nationalData } = useMemo(() => {
    if (!nationalRawData || nationalLevelId == null) return { nationalAreas: [] as Area[], nationalData: [] as IndicatorRawData[] };

    const personsData = nationalRawData.filter(
      (d) => d.MetricCategoryTypeName === 'Sex' && d.MetricCategoryName === 'Persons'
    );

    const nationalAreas = personsData.map((d) => ({
      AreaCode: d.AreaCode,
      AreaID: 0,
      AreaName: d.AreaName,
      Parents: [],
      SystemLevelID: nationalLevelId ?? SYSTEM_LEVELS.ICB,
      SystemLevelName: '',
    }));

    return { nationalAreas, nationalData: personsData };
  }, [nationalRawData, nationalLevelId]);

  // Stable reference so the map doesn't restyle every feature on each render
  const mapData = useMemo(
    () => nationalData.map((d) => ({ code: d.AreaCode, name: d.AreaName, value: d.Value })),
    [nationalData],
  );

  // Find organisation in areasByLevel (has correct Parents array from API)
  const orgFromAreas = useMemo(() => {
    if (!organisation) return null;
    for (const [, areaList] of areasByLevel) {
      const found = areaList.find((a) => a.AreaID === organisation.AreaID);
      if (found) return found;
    }
    return null;
  }, [organisation, areasByLevel]);

  // Skip legacy parent IDs that are not part of the current area hierarchy.
  const effectiveParentId = useMemo(() => {
    const parentIds = orgFromAreas?.Parents ?? organisation?.Parents ?? [];
    for (const parentId of parentIds) {
      for (const [, areaList] of areasByLevel) {
        if (areaList.some((area) => area.AreaID === parentId)) return parentId;
      }
    }
    return undefined;
  }, [orgFromAreas, organisation, areasByLevel]);

  // Fetch parent area data for benchmark comparison (e.g., ICB for PCN)
  const { data: parentIndicators2 } = useAreaIndicators(
    latestPeriod?.TimePeriodID,
    effectiveParentId
  );

  // Find parent indicator from fetched data
  const parentIndicator = useMemo(() => {
    return parentIndicators2?.find((ind) => ind.IndicatorID === selectedIndicatorId);
  }, [parentIndicators2, selectedIndicatorId]);

  // Get parent info for peer section
  const { parentName, parentValue } = useMemo(() => {
    let parentName: string | undefined;
    let parentValue: number | null = null;

    const parentId = effectiveParentId;
    if (!parentId) {
      return { parentName, parentValue };
    }

    // Get parent name from areas
    for (const [, areaList] of areasByLevel) {
      const parent = areaList.find((a) => a.AreaID === parentId);
      if (parent) {
        parentName = parent.AreaName
          .replace(/^NHS /, '')
          .replace(/ Integrated Care Board$/, '')
          .replace(/ Primary Care Network$/, '');
        break;
      }
    }

    // Get parent value from parent indicators
    if (parentIndicator) {
      const parentPersons = getPersonsData(parentIndicator);
      parentValue = parentPersons?.Data.Value ?? null;
    }

    return { parentName, parentValue };
  }, [effectiveParentId, areasByLevel, parentIndicator]);

  // England value for reference line (always available unless we ARE England)
  const englandValue = useMemo(() => {
    if (isEngland) return areaData?.Value ?? null;
    const englandInd = englandIndicators?.find(i => i.IndicatorID === selectedIndicatorId);
    if (!englandInd) return null;
    const persons = getPersonsData(englandInd);
    return persons?.Data.Value ?? null;
  }, [isEngland, areaData, englandIndicators, selectedIndicatorId]);

  // Region reference: walk the full ancestor chain (the region is 2-3 hops up
  // for Sub-ICBs and PCNs, not a direct parent)
  const { regionName, regionValue } = useMemo(() => {
    if (!orgFromAreas || isEngland) return { regionName: undefined as string | undefined, regionValue: null as number | null };

    const areaById = new Map<number, Area>();
    for (const areas of areasByLevel.values()) {
      for (const a of areas) areaById.set(a.AreaID, a);
    }
    let regionArea: Area | undefined;
    let current: Area | undefined = orgFromAreas;
    for (let hops = 0; current && hops < 6; hops++) {
      if (current.SystemLevelID === SYSTEM_LEVELS.REGION) {
        regionArea = current;
        break;
      }
      current = findKnownParentArea(current, areaById);
    }
    if (!regionArea) return { regionName: undefined, regionValue: null };

    // Cleaned like baselineName/parentName so downstream identity checks match
    const regionName = regionArea.AreaName
      .replace(/^NHS /, '')
      .replace(/ Integrated Care Board$/, '');

    // Value is only available when it's already fetched as parent or baseline
    if (effectiveParentId === regionArea.AreaID) {
      return { regionName, regionValue: parentValue };
    }
    if (baseline.AreaID === regionArea.AreaID && baselineData) {
      return { regionName, regionValue: baselineData.Value };
    }

    return { regionName, regionValue: null as number | null };
  }, [orgFromAreas, isEngland, areasByLevel, effectiveParentId, parentValue, baseline, baselineData]);


  // Comparison set for the peer position card follows the baseline:
  // England -> all organisations at this level; an ancestor -> same-level
  // organisations within it (siblings for the direct parent, otherwise the
  // national set filtered by parent chain).
  const peerScope = useMemo(() => {
    const levelName = SYSTEM_LEVEL_NAMES[levelId ?? SYSTEM_LEVELS.ICB] ?? 'organisation';
    if (baseline.SystemLevelID !== 1) {
      const scopedLabel = `${levelName}s in ${baselineName}`;
      const siblingValues = peerData.map((d) => d.Value);
      if (baseline.AreaID === effectiveParentId && siblingValues.length > 1) {
        return { values: siblingValues, label: scopedLabel, pending: false };
      }
      const ownAreas = levelId != null ? areasByLevel.get(levelId) : undefined;
      if (ownAreas?.length && nationalData.length > 0) {
        const areaById = new Map<number, Area>();
        for (const areas of areasByLevel.values()) {
          for (const a of areas) areaById.set(a.AreaID, a);
        }
        const inBaseline = new Set<string>();
        for (const area of ownAreas) {
          let current: Area | undefined = area;
          for (let hops = 0; current && hops < 6; hops++) {
            if (current.AreaID === baseline.AreaID) {
              inBaseline.add(area.AreaCode);
              break;
            }
            current = findKnownParentArea(current, areaById);
          }
        }
        const values = nationalData.filter((d) => inBaseline.has(d.AreaCode)).map((d) => d.Value);
        if (values.length > 1) {
          return { values, label: scopedLabel, pending: false };
        }
      }
      // Scoped values not loaded yet: hold the card rather than flash the
      // England scope. Falls through to England once loading settles.
      if (isLoadingNational || isLoadingAreas || isLoadingSiblings) {
        return { values: [] as Array<number | null>, label: scopedLabel, pending: true };
      }
    }
    return { values: nationalData.map((d) => d.Value), label: `${levelName}s in England`, pending: false };
  }, [peerData, nationalData, baseline, effectiveParentId, baselineName, levelId, areasByLevel, isLoadingNational, isLoadingAreas, isLoadingSiblings]);

  // Time period label
  const timePeriodLabel = latestPeriod?.TimePeriodName ?? '';

  const effectiveLevelId = isEngland ? SYSTEM_LEVELS.ENGLAND : levelId;

  const areaName = organisation?.AreaName
    .replace(/^NHS /, '')
    .replace(/ Integrated Care Board$/, '')
    .replace(/ Primary Care Network$/, '') ?? '';

  const formatFn = useCallback((v: number) => formatValue(v, indicator?.FormatDisplayName ?? ''), [indicator?.FormatDisplayName]);

  const handleSelectIndicator = useCallback((nextIndicatorId: number) => {
    if (nextIndicatorId === selectedIndicatorId) return;

    const nextUrl = buildUrl(`/dashboard/${nextIndicatorId}`, searchParams);
    window.history.pushState(null, '', nextUrl);
    setSelectedIndicatorId(nextIndicatorId);
  }, [selectedIndicatorId, searchParams]);

  // Convert indicator to the format expected by components
  const indicatorForComponents = useMemo(() => indicator ? ({
    ...indicator,
    DataUpdateInterval: indicator.DataUpdateInterval ?? null,
    IndicatorStatus: indicator.IndicatorStatus ?? null,
    HighestPriorityNotificationType: indicator.HighestPriorityNotificationType ?? null,
    NotificationCount: indicator.NotificationCount ?? 0,
  }) : null, [indicator]);

  if (!indicator && !isLoadingOrg && !loadingPeriods && !isLoadingArea) {
    return <IndicatorUnavailable failed={periodError || standardError || outcomeError} dashboardHref={buildUrl('/dashboard', searchParams)} />;
  }

  if (!indicator || !indicatorForComponents) {
    return (
      <div className="flex min-h-screen flex-col">
        <Header />
        <main className="flex-1 bg-nhs-pale-grey/30 p-4 sm:p-6">
          <div className="mx-auto max-w-6xl space-y-4">
            <h1 role="status" className="sr-only">Loading indicator data</h1>
            <Skeleton className="h-8 w-64 max-w-full" />
            <Skeleton className="h-4 w-96 max-w-full" />
            <Skeleton className="h-[400px]" />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="flex-1 bg-nhs-pale-grey/30 p-4 sm:p-6">
        <div className="mx-auto max-w-6xl">
          {/* Page header: eyebrow, indicator title, comparison controls */}
          <div className="mb-4 rounded-lg border border-gray-200 bg-white px-4 py-4 sm:px-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500">
                  <Link href={buildUrl('/dashboard', searchParams)} className="inline-flex items-center gap-1 hover:text-nhs-blue">
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                    Dashboard
                  </Link>
                  <span aria-hidden>/</span>
                  <span className="font-medium text-gray-700">{isEngland ? 'England' : areaName}</span>
                  {!isEngland && <span className="text-gray-600">{organisation?.SystemLevelName}</span>}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h1 className="text-pretty text-xl font-bold text-nhs-dark-blue sm:text-2xl">{cleanIndicatorTitle(indicator.IndicatorShortName)}</h1>
                  <span className="font-mono text-xs text-gray-600">{indicator.IndicatorCode}</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Badge variant={indicator.IndicatorTypeName === 'Outcome' ? 'secondary' : 'default'}>
                      {indicator.IndicatorTypeName}
                    </Badge>
                    <PolarityBadge
                      lowerIsBetter={lowerIsBetter}
                      recordedPrevalence={indicatorSection?.id === 'prevalence'}
                    />
                  </span>
                </div>
                <p className="mt-1.5 max-w-3xl text-sm text-gray-600">{indicator.IndicatorName}</p>
              </div>
              {!isEngland && <div className="shrink-0"><BaselineSelector /></div>}
            </div>

            {indicators && (
              <div className="mt-4 border-t border-gray-100 pt-3">
                <IndicatorNav
                  indicators={indicators}
                  currentId={selectedIndicatorId}
                  dataByIndicator={navDataByIndicator}
                  onSelectIndicator={handleSelectIndicator}
                />
              </div>
            )}
          </div>

          {/* All sections visible at once */}
          <div className="space-y-6">
            {/* Hero Section */}
            <HeroSection
              indicator={indicatorForComponents}
              areaData={areaData}
              baselineData={baselineData}
              baselineName={baselineName}
              previousData={previousData}
              areaName={areaName}
              isEngland={isEngland}
              timePeriodLabel={timePeriodLabel}
              lowerIsBetter={lowerIsBetter}
              recordedPrevalence={indicatorSection?.id === 'prevalence'}
              trendValues={areaTrendData.map(point => point.value)}
            />

            <TargetCard
              currentValue={areaData?.Value}
              targetValue={metricTimeSeries?.TargetValue}
              targetLabel={metricTimeSeries?.TargetLabel}
              numerator={areaData?.Numerator}
              denominator={areaData?.Denominator}
              formatDisplayName={indicator.FormatDisplayName}
              lowerIsBetter={lowerIsBetter}
            />

            {!isEngland && !peerScope.pending && (
              <PeerPositionCard
                indicator={indicator}
                areaName={areaName}
                areaValue={areaData?.Value}
                peerValues={peerScope.values}
                scopeLabel={peerScope.label}
                apiStats={getPersonsData(indicator)?.Data ?? null}
              />
            )}

            {/* Trend Section - data is already loaded from the main query! */}
            <TrendSection
              indicator={indicatorForComponents}
              areaTrendData={areaTrendData}
              baselineTrendData={baselineTrendData}
              baselineName={baselineName}
              areaName={areaName}
              areaCode={organisation?.AreaCode}
              timePeriod={formatTimePeriod(timePeriodLabel)}
              isLoading={false}
              isEngland={isEngland}
            />

            {/* Peer/Children Section (not shown for England) */}
            {!isEngland && (
              <PeerSection
                indicator={indicatorForComponents}
                peerData={peerData}
                peers={peers}
                childrenData={childrenData}
                childAreas={children}
                nationalData={nationalData}
                nationalAreas={nationalAreas}
                selectedAreaCode={organisation?.AreaCode ?? ''}
                baselineValue={baselineData?.Value ?? null}
                baselineName={baselineName}
                areaValue={areaData?.Value ?? null}
                parentName={parentName}
                parentValue={parentValue}
                englandValue={englandValue}
                regionValue={regionValue}
                regionName={regionName}
                levelId={effectiveLevelId ?? SYSTEM_LEVELS.ICB}
                lowerIsBetter={lowerIsBetter}
                isLoadingPeers={isLoadingSiblings}
                isLoadingChildren={isLoadingChildren}
                isLoadingNational={isLoadingNational}
                timePeriod={formatTimePeriod(timePeriodLabel)}
              />
            )}

            {/* Map Section - show for levels with boundary data */}
            {nationalData.length > 0 && (nationalLevelId === SYSTEM_LEVELS.REGION ||
              nationalLevelId === SYSTEM_LEVELS.ICB ||
              nationalLevelId === SYSTEM_LEVELS.SUB_ICB) && (
              <Card className="gap-2 py-4">
                <CardHeader className="gap-1">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">National map</CardTitle>
                    <CSVButton onClick={() => {
                      const rows = nationalData
                        .filter(d => d.Value !== null)
                        .sort((a, b) => (b.Value ?? 0) - (a.Value ?? 0))
                        .map(d => ({
                          Area: d.AreaName.replace(/^NHS /, '').replace(/ Integrated Care Board$/, ''),
                          'Area Code': d.AreaCode,
                          Value: d.Value,
                          Numerator: d.Numerator,
                          Denominator: d.Denominator,
                        }));
                      const periodSlug = formatTimePeriod(timePeriodLabel).replace(/\s+/g, '-');
                      const meta: CSVMetadata = [
                        ['Indicator', `${indicator.IndicatorShortName} (${indicator.IndicatorCode})`],
                        ['Area Type', SYSTEM_LEVEL_NAMES[nationalLevelId ?? SYSTEM_LEVELS.ICB]],
                        ['Period', formatTimePeriod(timePeriodLabel)],
                        ...(organisation ? [['Selected Area', `${areaName} (${organisation.AreaCode})`] as [string, string]] : []),
                      ];
                      downloadCSV(rows, `${indicator.IndicatorCode}-map-${organisation?.AreaCode ?? 'all'}-${periodSlug}`, meta);
                    }} />
                  </div>
                  <CardDescription className="text-xs">
                    {indicator.IndicatorShortName} by {SYSTEM_LEVEL_NAMES[nationalLevelId ?? SYSTEM_LEVELS.ICB]}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ChoroplethMap
                    data={mapData}
                    levelId={nationalLevelId ?? SYSTEM_LEVELS.ICB}
                    selectedAreaCode={organisation?.AreaCode}
                    baselineValue={indicatorSection?.id === 'prevalence' ? null : baselineData?.Value ?? null}
                    baselineName={baselineName}
                    lowerIsBetter={lowerIsBetter}
                    formatValue={formatFn}
                    height={450}
                  />
                </CardContent>
              </Card>
            )}

            {/* Demographics Grid */}
            <div>
              <h2 className="mb-1 text-lg font-semibold text-nhs-dark-blue">Indicator results by demographic group</h2>
              <p className="mb-4 text-sm text-gray-500">
                How the indicator value differs between groups. Each bar shows the result for that group, not its size.
              </p>
              <DemographicsGrid
                indicator={indicatorForComponents}
                areaData={areaAllData}
                baselineData={baselineAllData}
                baselineName={baselineName}
                areaName={areaName}
                areaCode={organisation?.AreaCode}
                timePeriod={formatTimePeriod(timePeriodLabel)}
                isEngland={isEngland}
                isLoading={isLoadingArea || isLoadingBaseline}
                lowerIsBetter={lowerIsBetter}
              />
            </div>

            {/* Population Profile */}
            <div>
              <h2 className="mb-1 text-lg font-semibold text-nhs-dark-blue">Who is in the eligible population?</h2>
              <p className="mb-4 text-sm text-gray-500">
                How the people this indicator covers are spread across groups. These are population shares, not indicator results.
              </p>
              <PopulationProfile
                areaData={areaAllData}
                baselineData={baselineAllData}
                areaName={areaName}
                baselineName={baselineName}
                isEngland={isEngland}
                isLoading={isLoadingArea || isLoadingBaseline}
                indicatorName={indicator.IndicatorShortName}
                indicatorCode={indicator.IndicatorCode}
                areaCode={organisation?.AreaCode}
                timePeriod={formatTimePeriod(timePeriodLabel)}
              />
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
