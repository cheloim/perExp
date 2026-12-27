import { SkeletonCard } from "../ui/Skeleton";

export default function DashboardSkeleton() {
  return (
    <div className="@container space-y-6 p-1" aria-label="Cargando Dashboard">
      <SkeletonCard lines={2} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <SkeletonCard key={index} lines={2} />
        ))}
      </div>
      <SkeletonCard lines={6} />
    </div>
  );
}
