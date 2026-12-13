'use client';

import { useSearchParams } from 'next/navigation';
import { useOrganisation } from '@/providers/organisation-context';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { AreaChangeDialog } from './area-change-dialog';

export function DashboardArea({ children }: { children: React.ReactNode }) {
  const { organisation, isLoading, retiredArea, requestedAreaId } = useOrganisation();
  const area = useSearchParams().get('area');
  const id = Number(area);
  const valid = Number.isSafeInteger(id) && id > 0;
  if (organisation && (!area || organisation.AreaID === id)) return children;

  const pending = isLoading || (valid && (requestedAreaId !== id || !!organisation));
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex flex-1 items-center justify-center bg-nhs-pale-grey/30 px-4 py-12">
        <div className="max-w-md space-y-4 text-center" role="status">
          <h1 className="text-xl font-bold text-nhs-dark-blue">
            {pending ? 'Loading area results' : area ? 'Could not load this area' : 'Choose an area'}
          </h1>
          {pending ? (
            <div className="mx-auto size-8 animate-spin rounded-full border-4 border-nhs-blue border-t-transparent motion-reduce:animate-none" />
          ) : (
            <>
              <p className="text-gray-600">
                {area && !retiredArea ? 'Check the link or try again later. You can also choose another area.'
                  : 'Search for England, a region, an ICB, a sub-ICB or a PCN to view its results.'}
              </p>
              <div className="flex items-center justify-center gap-4">
                {area && <button type="button" className="text-sm font-medium text-nhs-blue underline" onClick={() => window.location.reload()}>Try again</button>}
                <AreaChangeDialog />
              </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
