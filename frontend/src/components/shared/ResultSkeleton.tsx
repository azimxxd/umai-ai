export default function ResultSkeleton() {
  return (
    <div className="flex flex-1 flex-col" aria-label="Загрузка результата" aria-busy="true">
      <div className="flex gap-2 p-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-10 w-40 animate-pulse rounded-2xl bg-brand-100" />
        ))}
      </div>
      <div className="space-y-4 px-6 pb-6">
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="h-5 animate-pulse rounded-full bg-slate-200"
            style={{ width: `${90 - i * 8}%` }}
          />
        ))}
        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-blob bg-brand-50" />
          ))}
        </div>
      </div>
    </div>
  );
}
