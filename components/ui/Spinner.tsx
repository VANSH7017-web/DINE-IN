export function Spinner({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      role="status"
      aria-label="Loading"
    />
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="text-center py-16 px-6">
      <p className="font-display font-700 text-xl mb-1">{title}</p>
      {hint && <p className="text-sm opacity-60">{hint}</p>}
    </div>
  );
}
