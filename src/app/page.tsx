import Link from 'next/link';
import { Globe, Heart, BarChart3, List, ArrowRight, Bot } from 'lucide-react';
import { EnglandSnapshot } from '@/components/landing/england-snapshot';
import { getEnglandSnapshot } from '@/lib/api/england-snapshot';
import { Footer } from '@/components/layout/footer';
import { OrganisationSearch } from '@/components/landing/organisation-search';
import { ENGLAND_DASHBOARD_HREF } from '@/lib/constants/geography';

const EXPLORE_LINKS = [
  {
    label: 'England overview',
    description: 'National trends and time series',
    icon: Globe,
    iconClass: 'bg-nhs-blue text-white',
    href: ENGLAND_DASHBOARD_HREF,
  },
  {
    label: 'Indicators',
    description: 'Browse every CVD indicator',
    icon: List,
    iconClass: 'bg-nhs-bright-blue text-white',
    href: '/indicators',
  },
  {
    label: 'Benchmarks',
    description: 'Rank and compare areas',
    icon: BarChart3,
    iconClass: 'bg-nhs-dark-blue text-white',
    href: '/benchmarks',
  },
  {
    label: 'Ask with AI',
    description: 'Query data in ChatGPT or Claude',
    icon: Bot,
    iconClass: 'bg-nhs-blue/10 text-nhs-blue',
    href: '/skills',
  },
] as const;

function HomepageExplainer() {
  return (
    <section aria-labelledby="about-explorer-heading" className="mt-7 max-w-3xl">
      <h2 id="about-explorer-heading" className="sr-only">
        About this explorer
      </h2>
      <p className="text-sm leading-6 text-gray-600">
        Unofficial public CVDPREVENT explorer for analysts, commissioners and improvement teams.
        Covers England, Regions, ICBs, Sub-ICBs and PCNs (PCN is the lowest geography). Not the
        official Data and Improvement Tool and not affiliated with NHS England.
      </p>
    </section>
  );
}

function ExploreLinks() {
  const className =
    'group flex min-h-[4.25rem] w-full items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-nhs-blue/40 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-nhs-blue/50';

  return (
    <nav aria-label="Explore" className="mt-10 border-t border-slate-200 pt-7">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {EXPLORE_LINKS.map(({ label, description, icon: Icon, iconClass, href }) => (
          <li key={label} className="flex">
            <Link href={href} className={className}>
              <span className={`inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${iconClass}`}>
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-nhs-dark-blue">{label}</span>
                <span className="block text-xs leading-4 text-gray-500">{description}</span>
              </span>
              <ArrowRight
                className="h-4 w-4 flex-shrink-0 text-nhs-blue opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:opacity-100"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export const revalidate = 3600;

export default async function HomePage() {
  const snapshot = await getEnglandSnapshot();
  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[#eaf4fc] via-[#f7fafc] to-white">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:px-8 sm:py-12">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 text-nhs-dark-blue">
          <div className="flex items-center gap-2 text-base font-bold tracking-tight sm:gap-3 sm:text-xl">
            <span className="grid size-8 place-items-center rounded-xl bg-nhs-blue text-white sm:size-10">
              <Heart className="size-5" fill="currentColor" aria-hidden />
            </span>
            <span>CVD<span className="font-normal">PREVENT</span></span>
          </div>
          <span className="text-xs text-slate-600 sm:border-l sm:border-slate-300 sm:pl-4 sm:text-sm">Unofficial data explorer</span>
        </header>

        <div className="mt-9 grid items-start gap-9 lg:mt-14 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
          <section className="min-w-0 lg:pt-6">
            <h1 className="max-w-xl text-balance text-4xl font-bold tracking-tight text-nhs-dark-blue sm:text-5xl sm:leading-[1.08]">
              Cardiovascular prevention in your area
            </h1>
            <p className="mt-4 max-w-lg text-pretty text-base leading-relaxed text-slate-700 sm:text-lg">
              See where results are improving, compare progress with England and explore differences between population groups.
            </p>
            <h2 className="mb-2 mt-7 font-semibold text-slate-900">Find a region, ICB, sub-ICB or PCN</h2>
            <OrganisationSearch />
          </section>
          <EnglandSnapshot data={snapshot} />
        </div>
        <ExploreLinks />
        <HomepageExplainer />
      </main>
      <Footer />
    </div>
  );
}
