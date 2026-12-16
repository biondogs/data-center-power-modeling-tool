export default function Loading() {
  return <div role="status" className="space-y-4">
    <span>Loading model…</span>
    <div aria-hidden className="h-60 animate-pulse rounded-xl bg-muted" />
  </div>;
}
