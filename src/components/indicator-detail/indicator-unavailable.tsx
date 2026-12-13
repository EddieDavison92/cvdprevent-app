import Link from 'next/link';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { Button } from '@/components/ui/button';

export function IndicatorUnavailable({ failed, dashboardHref }: { failed: boolean; dashboardHref?: string }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex flex-1 items-center justify-center bg-nhs-pale-grey/30 p-4">
        <div className="max-w-md space-y-4 text-center">
          <h1 className="text-xl font-bold text-nhs-dark-blue">
            {failed ? 'Could not load this indicator' : 'Indicator not available'}
          </h1>
          <p className="text-gray-600">
            {failed ? 'There was a problem loading the latest results. Try again in a moment.'
              : 'This indicator is missing from the latest results. Check the link or choose another indicator.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {failed && <Button onClick={() => window.location.reload()}>Try again</Button>}
            {dashboardHref && <Button variant="outline" asChild><Link href={dashboardHref}>Back to dashboard</Link></Button>}
            <Button variant={failed ? 'outline' : 'default'} asChild><Link href="/indicators">Browse indicators</Link></Button>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
