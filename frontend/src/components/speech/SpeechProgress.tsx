export default function SpeechProgress({
  label,
  completed,
  total,
}: {
  label: string;
  completed: number;
  total: number;
}) {
  return (
    <div className="space-y-2">
      <p className="caption-1 text-ink/70" aria-live="polite">{label}</p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={completed}
        aria-valuemax={total}
        className="h-2 overflow-hidden rounded-full bg-brand-100"
      >
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${(completed / total) * 100}%` }} />
      </div>
    </div>
  );
}
