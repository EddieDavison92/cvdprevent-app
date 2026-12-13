'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { ReviewChart } from '@/components/charts/review-chart';
import { ENGLAND_AREA_ID, ENGLAND_DASHBOARD_HREF } from '@/lib/constants/geography';
import { changeSince } from '@/lib/utils/period-review';
import type { SnapshotMeasure } from '@/lib/api/england-snapshot';

function Change({ value, label }: { value: number | null; label: string }) {
  if (value === null) return null;
  return (
    <span className="text-xs text-slate-600">
      <strong className="mr-1 font-semibold tabular-nums text-slate-900">{value > 0 ? '+' : ''}{value.toFixed(2)} pp</strong>
      vs {label}
    </span>
  );
}

export function EnglandSnapshot({ data }: { data: SnapshotMeasure[] }) {
  const [code, setCode] = useState('');
  const row = data.find(item => item.code === code) ?? data[0];
  const latest = row?.points.at(-1);
  return (
    <section aria-label="England snapshot" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-nhs-dark-blue/5 sm:p-7">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-nhs-dark-blue">England snapshot</h2>
        <span className="text-sm text-slate-600">{latest?.label}</span>
      </div>
      {!row || !latest ? (
        <p className="my-6 text-sm text-slate-600">National results are temporarily unavailable.</p>
      ) : (
        <>
          <div className="my-4 flex flex-wrap gap-1 border-b border-slate-200">
            {data.map(item => (
              <button key={item.code} type="button" aria-pressed={item === row} onClick={() => setCode(item.code)}
                className="border-b-2 border-transparent px-1 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 aria-pressed:border-nhs-blue aria-pressed:text-nhs-blue sm:px-3 sm:text-sm">
                {item.label}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            <h3 className="text-base font-medium leading-snug text-slate-800">{row.title}</h3>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
              <p className="text-4xl font-bold tracking-tight text-nhs-dark-blue">{latest.area?.toFixed(2)}%</p>
              <div className="grid gap-1">
                <Change value={changeSince(row.points, 'area', 'year')} label={row.points.at(-5)!.label} />
                <Change value={changeSince(row.points, 'area', 'quarter')} label={row.points.at(-2)!.label} />
              </div>
            </div>
            <ReviewChart key={row.code} points={row.points} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-600">
            <span>pp = percentage points</span>
            <Link className="inline-flex items-center gap-1 font-semibold text-nhs-blue hover:underline" href={`/dashboard/${row.id}?area=${ENGLAND_AREA_ID}`}>
              View indicator <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </>
      )}
      {!row && <Link href={ENGLAND_DASHBOARD_HREF} className="text-sm font-medium text-nhs-blue">Explore England</Link>}
    </section>
  );
}
