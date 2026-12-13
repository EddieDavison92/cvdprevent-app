import type { AllIndicatorsForAreaResponse } from '@/lib/api/types';
import { getLatestPeriod, getTimePeriods } from '@/lib/api/time-periods';
import { ENGLAND_AREA_ID } from '@/lib/constants/geography';
import { buildPeriodReview } from '@/lib/utils/period-review';

const measures = [
  ['CVDP007HYP', 'Blood pressure', 'Blood pressure at target in people with recorded hypertension'],
  ['CVDP012CHOL', 'Cholesterol', 'Cholesterol at target in people with recorded cardiovascular disease'],
  ['CVDP002SMOK', 'Smoking', 'Smokers with CVD or risk factors offered support or treatment'],
];

// Keep the full national dataset off the search page.
export async function GET() {
  try {
    const period = getLatestPeriod(await getTimePeriods(), 'standard');
    if (!period) throw new Error('Missing standard period');
    // The raw response exceeds the Next.js data cache limit. Cache only the snapshot at the CDN.
    const response = await fetch(
      `https://api.cvdprevent.nhs.uk/indicator?timePeriodID=${period.TimePeriodID}&areaID=${ENGLAND_AREA_ID}`,
      { cache: 'no-store', signal: AbortSignal.timeout(25_000) },
    );
    if (!response.ok) throw new Error('England results unavailable');
    const { indicatorList } = await response.json() as AllIndicatorsForAreaResponse;
    const { rows } = buildPeriodReview(indicatorList, period, 'year');
    const snapshot = measures.flatMap(([code, label, title]) => {
      const row = rows.find(item => item.code === code);
      return row ? [{ ...row, label, title }] : [];
    });
    return Response.json(snapshot, {
      headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=21600' },
    });
  } catch {
    return Response.json({ error: 'England results unavailable' }, { status: 502 });
  }
}
