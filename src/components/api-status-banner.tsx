'use client';

import { AlertTriangle } from 'lucide-react';

interface ApiUnavailableProps {
  className?: string;
}

export function ApiUnavailable({ className }: ApiUnavailableProps) {
  return (
    <div role="alert" className={`flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 ${className ?? ''}`}>
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
      <div>
        <p className="font-semibold">Some results could not be loaded</p>
        <p className="mt-1 text-amber-700">
          Check your connection and try again. Results already shown may be incomplete.
          {' '}<button type="button" className="font-semibold underline" onClick={() => window.location.reload()}>Try again</button>
        </p>
      </div>
    </div>
  );
}
