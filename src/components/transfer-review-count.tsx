import { SidebarCount } from "./sidebar-count";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const transferPath = "/api/admin/buyer-transfers";

export function TransferReviewCount({ sidebar = false }: { sidebar?: boolean }) {
  const { data } = useQuery({
    queryKey: [transferPath, "review-count"],
    queryFn: ({ signal }) => api.request<{ total: number }>(transferPath + "/review-count", { signal }),
    staleTime: 4000,
    refetchInterval: sidebar ? 15000 : 5000,
  });
  if (!data?.total) return null;
  const label = `待審核 ${data.total} 筆`;
  if (sidebar) return <SidebarCount count={data.total} label={label} />;
  return (
    <span
      aria-label={label}
      className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold tabular-nums text-white"
    >
      {data.total}
    </span>
  );
}
