import { api } from "@/lib/api";

export function exceptionQueue<T extends { total: number }>(
  endpoint: string, status = "open", page = 1, search = "", limit = 20,
) {
  const params = new URLSearchParams({ status, page: String(page), search, ...(limit === 20 ? {} : { limit: String(limit) }) });
  return {
    queryKey: [endpoint, status, page, search, limit],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      api.request<T>(endpoint + "?" + params, { signal }),
    refetchInterval: endpoint === "/api/admin/delivery-exceptions" ? 5000 : 60000,
    refetchOnWindowFocus: "always" as const,
  };
}
