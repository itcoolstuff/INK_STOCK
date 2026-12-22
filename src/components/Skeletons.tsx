export function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Desktop sidebar placeholder */}
      <div className="hidden lg:block lg:w-60 lg:shrink-0 bg-white border-r border-slate-200 p-4 space-y-3">
        <div className="h-9 w-36 bg-slate-200/80 rounded-lg animate-pulse" />
        <div className="pt-4 space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-10 w-full bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>

      {/* Main content placeholder */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="h-[52px] lg:h-16 bg-[#0F2942] lg:bg-white lg:border-b lg:border-slate-200 px-4 lg:px-8 flex items-center justify-between pt-safe">
          <div className="h-5 w-32 bg-white/20 lg:bg-slate-200 rounded animate-pulse" />
        </div>

        <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="h-3 w-24 bg-slate-200/80 rounded animate-pulse" />
                <div className="h-7 w-16 bg-slate-200 rounded animate-pulse" />
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="h-4 w-44 bg-slate-200 rounded animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="h-4 w-36 bg-slate-200 rounded animate-pulse" />
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
