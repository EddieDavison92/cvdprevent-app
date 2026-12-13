import Link from 'next/link';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex flex-1 items-center justify-center bg-nhs-pale-grey/30 px-4 py-12">
        <div className="max-w-md space-y-4 text-center">
          <p className="font-mono text-sm text-gray-600">404</p>
          <h1 className="text-2xl font-bold text-nhs-dark-blue">Page not found</h1>
          <p className="text-gray-600">Check the link or search for an area or indicator.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild><Link href="/">Go home</Link></Button>
            <Button variant="outline" asChild><Link href="/indicators">Browse indicators</Link></Button>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
