'use client';

import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { LineChart } from '@/components/charts/line-chart';
import { ChartTableToggle, useChartTableActions, type TableColumn } from '@/components/charts';
import type { Indicator } from '@/lib/api/types';
import { formatValue, formatDiff, parsePeriodDate } from '@/lib/utils/format';
import { NHS_COLORS } from '@/lib/constants/colors';

interface TrendDataPoint {
  period: string;
  value: number | null;
  numerator?: number | null;
  denominator?: number | null;
}

interface TrendSectionProps {
  indicator: Indicator;
  areaTrendData: TrendDataPoint[];
  baselineTrendData: TrendDataPoint[];
  baselineName?: string;
  areaName: string;
  areaCode?: string;
  timePeriod?: string;
  isLoading?: boolean;
  isEngland?: boolean;
  compact?: boolean;
}

export function TrendSection({
  indicator,
  areaTrendData,
  baselineTrendData,
  baselineName = 'England',
  areaName,
  areaCode,
  timePeriod,
  isLoading,
  isEngland,
  compact,
}: TrendSectionProps) {
  const formatFn = useMemo(() => (v: number) => formatValue(v, indicator.FormatDisplayName), [indicator.FormatDisplayName]);

  const fmtDisplay = indicator.FormatDisplayName;

  // When viewing England, areaTrendData contains England's data (no separate fetch)
  const series = useMemo(() => isEngland
    ? [
        {
          name: 'England',
          data: areaTrendData.map((d) => ({ x: d.period, y: d.value, numerator: d.numerator, denominator: d.denominator })),
          color: NHS_COLORS.blue,
        },
      ]
    : [
        {
          name: areaName,
          data: areaTrendData.map((d) => ({ x: d.period, y: d.value, numerator: d.numerator, denominator: d.denominator })),
          color: NHS_COLORS.blue,
        },
        {
          name: baselineName,
          data: baselineTrendData.map((d) => ({ x: d.period, y: d.value, numerator: d.numerator, denominator: d.denominator })),
          color: NHS_COLORS.darkGrey,
        },
      ], [isEngland, areaName, baselineName, areaTrendData, baselineTrendData]);

  const hasData = series.some((s) => s.data.some((d) => d.y !== null));

  // Build table data - merge area and baseline data by period, compute gap and change
  const tableData = useMemo(() => {
    const periods = new Set([
      ...areaTrendData.map((d) => d.period),
      ...baselineTrendData.map((d) => d.period),
    ]);

    const sorted = Array.from(periods)
      .sort((a, b) => parsePeriodDate(a).getTime() - parsePeriodDate(b).getTime());

    return sorted.map((period, idx) => {
      const areaPoint = areaTrendData.find((d) => d.period === period);
      const baselinePoint = baselineTrendData.find((d) => d.period === period);
      const areaValue = areaPoint?.value ?? null;
      const baselineValue = baselinePoint?.value ?? null;

      // Gap to baseline
      const gap = areaValue !== null && baselineValue !== null ? areaValue - baselineValue : null;

      // Change from previous period
      const prevPeriod = idx > 0 ? sorted[idx - 1] : null;
      const prevAreaPoint = prevPeriod ? areaTrendData.find((d) => d.period === prevPeriod) : null;
      const change = areaValue !== null && prevAreaPoint?.value != null
        ? areaValue - prevAreaPoint.value
        : null;

      return { period, areaValue, baselineValue, gap, change };
    });
  }, [areaTrendData, baselineTrendData]);

  const tableColumns: TableColumn[] = useMemo(() => {
    const fmtDiff = (v: unknown) => {
      if (v == null) return '—';
      return formatDiff(v as number, fmtDisplay);
    };

    const cols: TableColumn[] = [
      { key: 'period', header: 'Period', align: 'left' },
      {
        key: 'areaValue',
        header: isEngland ? 'England' : areaName,
        align: 'right',
        format: (v) => v != null ? formatFn(v as number) : '—',
      },
    ];
    if (!isEngland) {
      cols.push(
        {
          key: 'baselineValue',
          header: baselineName,
          align: 'right',
          format: (v) => v != null ? formatFn(v as number) : '—',
        },
        {
          key: 'gap',
          header: `Gap`,
          align: 'right',
          format: fmtDiff,
        },
      );
    }
    cols.push({
      key: 'change',
      header: 'Change',
      align: 'right',
      format: fmtDiff,
    });
    return cols;
  }, [isEngland, areaName, baselineName, formatFn, fmtDisplay]);

  const periodSlug = timePeriod?.replace(/\s+/g, '-') ?? '';
  const { viewMode, actions } = useChartTableActions({
    tableData,
    columns: tableColumns,
    filename: `${indicator.IndicatorCode}-trend${areaCode ? `-${areaCode}` : ''}${periodSlug ? `-${periodSlug}` : ''}`,
    metadata: [
      ['Indicator', `${indicator.IndicatorShortName} (${indicator.IndicatorCode})`],
      ['Area', areaCode ? `${areaName} (${areaCode})` : areaName],
      ...(timePeriod ? [['Period', timePeriod] as [string, string]] : []),
    ],
    fullscreen: {
      title: 'Performance over time',
      description: indicator.IndicatorShortName,
      chart: (
        <LineChart
          key={`${indicator.IndicatorID}-fullscreen`}
          series={series}
          yAxisLabel={indicator.AxisCharacter}
          formatValue={formatFn}
          height="100%"
          diffSuffix={fmtDisplay.includes('%') ? 'pp' : ''}
        />
      ),
    },
  });

  return (
    <Card className={compact ? 'gap-0 border-0 py-0 shadow-none' : 'gap-2 py-4'}>
      <CardHeader className={compact ? 'gap-0 px-0' : 'gap-1'}>
        <div className="flex flex-wrap items-center justify-between">
          <CardTitle className={compact ? 'text-sm' : 'text-lg'}>Performance over time</CardTitle>
          {hasData && !isLoading && actions}
        </div>
        {!compact && <CardDescription className="text-xs">
          {indicator.IndicatorShortName}
        </CardDescription>}
      </CardHeader>
      <CardContent className={compact ? 'px-0' : undefined}>
        {isLoading ? (
          <div className="flex h-[300px] items-center justify-center text-gray-600">
            Loading...
          </div>
        ) : !hasData ? (
          <div className="flex h-[200px] items-center justify-center text-gray-500">
            No trend data available
          </div>
        ) : (
          <ChartTableToggle
            chart={
              <LineChart
                key={indicator.IndicatorID}
                series={series}
                yAxisLabel={indicator.AxisCharacter}
                formatValue={formatFn}
                height={compact ? 218 : 300}
                diffSuffix={fmtDisplay.includes('%') ? 'pp' : ''}
              />
            }
            tableData={tableData}
            columns={tableColumns}
            viewMode={viewMode}
          />
        )}
      </CardContent>
    </Card>
  );
}
