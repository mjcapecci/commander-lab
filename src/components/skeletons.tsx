// Suspense fallbacks. They mirror the layout of what they stand in for.

function Block({ className }: { className: string }) {
  return <div className={`skeleton ${className}`} />;
}

function Status({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function HeaderUserSkeleton() {
  return <Block className="h-8 w-24" />;
}

export function DeckGridSkeleton() {
  return (
    <Status label="Loading decks">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card overflow-hidden">
            <Block className="aspect-[2/1] rounded-none" />
            <div className="space-y-2 p-4">
              <Block className="h-4 w-2/3" />
              <Block className="h-3 w-1/2" />
            </div>
            <div className="flex justify-between border-t border-border px-4 py-2.5">
              <Block className="h-4 w-16" />
              <Block className="h-4 w-14" />
            </div>
          </div>
        ))}
      </div>
    </Status>
  );
}

export function DeckPageSkeleton() {
  return (
    <Status label="Loading deck">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <div className="space-y-2">
          <Block className="h-7 w-64" />
          <Block className="h-4 w-48" />
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Block key={i} className="h-24" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Block key={i} className="h-56" />
          ))}
        </div>
        <Block className="h-64" />
      </div>
    </Status>
  );
}

export function GoldfishSkeleton() {
  return (
    <Status label="Setting up the table">
      <div className="grid gap-4 p-4 xl:grid-cols-[1fr_300px]">
        <div className="space-y-3">
          <Block className="h-10" />
          <Block className="h-72" />
          <Block className="h-40" />
        </div>
        <Block className="h-64" />
      </div>
    </Status>
  );
}

export function AuthFormSkeleton() {
  return (
    <Status label="Loading">
      <div className="mx-auto mt-16 w-full max-w-sm space-y-6 px-4">
        <Block className="h-7 w-40" />
        <Block className="h-72" />
      </div>
    </Status>
  );
}
