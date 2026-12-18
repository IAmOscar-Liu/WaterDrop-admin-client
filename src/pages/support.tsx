import { useSupport, UnreadBadge } from "@/components/support/unread";
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { MessagesSquare, RefreshCw, Search } from "lucide-react";
import { api } from "@/lib/api";
import {
  customer,
  key,
  preview,
  root,
  type RoomPage,
  type Room,
} from "@/lib/support";
import { ErrorPanel, Loading } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Thread } from "@/components/support/thread";
import { clock, date } from "@/components/support/message";

export function SupportPage() {
  const { live } = useSupport();
  const [selected, select] = useState<Room>();
  const [search, setSearch] = useState("");
  const list = useInfiniteQuery({
    queryKey: [...key, "rooms"],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api.request<RoomPage>(
        root + "/sync/list?supportOnly=true&limit=50&page=" + pageParam,
        { signal },
      ),
    getNextPageParam: (p) => (p.page < p.totalPages ? p.page + 1 : undefined),
    staleTime: 0,
  });
  const rooms = Array.from(
    new Map(
      list.data?.pages.flatMap((p) => p.rooms.map((r) => [r.id, r] as const)),
    ).values(),
  );
  const matches = rooms.filter((r) =>
    [customer(r), r.user.email, r.user.id]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const current = rooms.find((r) => r.id === selected?.id) ?? selected;
  return (
    <div className="flex h-[calc(100dvh-10rem)] min-h-[480px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <aside
        className={`w-full min-w-0 flex-col border-r lg:flex lg:w-[32%] lg:min-w-64 lg:max-w-96 ${current ? "hidden" : "flex"}`}
      >
        <div className="space-y-3 border-b p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">
              客服對話{" "}
              <span className="text-sm text-slate-500">
                {list.data?.pages[0].total}
              </span>
            </h2>
            <span className="ml-auto flex items-center gap-1.5 text-xs text-slate-500">
              <span
                className={`size-2 rounded-full ${live ? "bg-emerald-500" : "bg-amber-400"}`}
              />
              {live ? "即時連線" : "定時更新"}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="重新整理"
              onClick={() => list.refetch()}
            >
              <RefreshCw />
            </Button>
          </div>
          <label className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-slate-500">
            <Search className="size-4" />
            <input
              type="search"
              className="min-w-0 flex-1 text-sm text-slate-900 outline-none"
              placeholder="搜尋已載入的姓名或信箱"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.isPending ? (
            <Loading />
          ) : list.error ? (
            <ErrorPanel error={list.error} onRetry={() => list.refetch()} />
          ) : (
            !matches.length && (
              <p className="p-6 text-center text-sm text-slate-500">
                {search ? "沒有符合的對話" : "目前沒有客服對話"}
              </p>
            )
          )}
          {matches.map((r) => (
            <button
              key={r.id}
              aria-pressed={current?.id === r.id}
              className={`flex w-full items-center gap-3 border-b border-slate-100 p-4 text-left hover:bg-slate-50 ${current?.id === r.id ? "bg-sky-50 shadow-[inset_3px_0_#0284c7]" : ""}`}
              onClick={() => select(r)}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-200 font-semibold text-slate-700">
                {Array.from(customer(r))[0]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <strong className="truncate text-sm">{customer(r)}</strong>
                  <span className="shrink-0 text-xs text-slate-500">
                    {date(r.lastActivityAt) === date(new Date().toISOString())
                      ? clock(r.lastActivityAt)
                      : date(r.lastActivityAt)}
                  </span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-1">
                  <span className="truncate text-sm text-slate-500">
                    {preview(r.lastMessage)}
                  </span>
                  <UnreadBadge count={r.totalUnread} />
                </span>
              </span>
            </button>
          ))}
          {list.hasNextPage && (
            <Button
              className="mx-auto my-3 flex"
              variant="outline"
              disabled={list.isFetching}
              onClick={() => list.fetchNextPage()}
            >
              載入更多對話
            </Button>
          )}
        </div>
      </aside>
      {current ? (
        <Thread
          key={current.id}
          room={current}
          back={() => select(undefined)}
        />
      ) : (
        <div className="hidden flex-1 flex-col items-center justify-center gap-3 bg-slate-50 text-slate-500 lg:flex">
          <MessagesSquare className="size-10 text-slate-400" />
          <h2 className="font-semibold text-slate-800">水滴客服</h2>
          <p className="text-sm">從左側選擇對話，查看訊息並回覆用戶。</p>
        </div>
      )}
    </div>
  );
}
