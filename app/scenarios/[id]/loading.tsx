import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading scenario</span>
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-12" />
      <Skeleton className="h-80" />
    </div>
  );
}
