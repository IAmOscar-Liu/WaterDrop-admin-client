import { StatusCount } from "@/components/status-count";
import { useQueueStatus } from "@/lib/use-queue-status";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { RefreshCw, Search, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { dateTime } from "@/lib/format";
import {
  amounts,
  queue,
  statuses,
  walletName,
  type Direction,
  type WalletRow,
} from "@/lib/wallet-requests";
import { WalletReview } from "@/components/wallet-review";
import { Button } from "@/components/ui/button";
import { Loading, ErrorPanel } from "@/components/feedback";

export function WalletRequests({ direction }: { direction: Direction }) {
  const deposit = direction === "deposit";
  const Icon = deposit ? ArrowDownLeft : ArrowUpRight;
  const [params, setParams] = useSearchParams();
  const [row, select] = useState<WalletRow>();
  const [message, setMessage] = useState("");
  const page = Math.max(1, parseInt(params.get("page") || "1", 10) || 1);
  const tabs = { ...statuses, all: "全部紀錄" };
  const [status] = useQueueStatus(
    tabs,
    "pending",
    deposit ? "processing" : undefined,
  );
  const filters: Record<string, string> = { page: String(page), limit: "20" };
  if (status !== "all") filters.status = status;
  for (const key of ["seller", "search", "wallet"])
    if (params.get(key)) filters[key] = params.get(key)!;
  const q = useQuery(queue(direction, filters));
  const data = q.data;
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete("page");
    next.set(key, value);
    setParams(next);
    setMessage("");
  }
  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Icon className="size-6 text-blue-700" />
            {deposit ? "入金管理" : "出金管理"}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {deposit
              ? "請先核對銀行收款，再依實收金額入帳至賣家廣告錢包。"
              : "請依申請詳情核對付款方式與金額，確認付款紀錄後再結案。"}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void q.refetch()}
          disabled={q.isFetching}
        >
          <RefreshCw />
          重新整理
        </Button>
      </header>
      <form
        key={params.toString()}
        className="flex flex-wrap gap-3 rounded-xl border bg-white p-4 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const next = new URLSearchParams({ status });
          for (const key of ["seller", "search", "wallet"]) {
            const value = String(form.get(key) ?? "").trim();
            if (value) next.set(key, value);
          }
          setParams(next);
          setMessage("");
        }}
      >
        <input
          aria-label="賣家"
          name="seller"
          defaultValue={filters.seller}
          maxLength={120}
          className="h-9 min-w-0 flex-auto rounded-lg border px-3"
          placeholder="賣家名稱或 ID"
        />
        <input
          aria-label="申請編號"
          name="search"
          defaultValue={filters.search}
          pattern="[0-9a-fA-F\-]{1,36}"
          title="請輸入申請編號開頭"
          className="h-9 min-w-0 flex-auto rounded-lg border px-3"
          placeholder="申請編號（可輸入開頭）"
        />
        {!deposit && (
          <select
            className="rounded-lg border px-2"
            aria-label="錢包"
            name="wallet"
            defaultValue={filters.wallet}
          >
            <option value="">全部錢包</option>
            <option value="revenue">收益錢包</option>
            <option value="advertising">廣告錢包</option>
          </select>
        )}
        <Button className="h-9">
          <Search />
          查詢
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-9"
          onClick={(e) => {
            e.currentTarget.form?.reset();
            setParams({ status: "pending" });
            setMessage("");
          }}
        >
          清除
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {Object.entries(tabs)
          .filter(([key]) => !deposit || key !== "processing")
          .map(([key, label]) => (
            <Button
              key={key}
              className="group gap-1"
              aria-pressed={status === key}
              variant={status === key ? "default" : "outline"}
              onClick={() => update("status", key)}
            >
              {label}
              <StatusCount
                value={
                  data?.counts &&
                  (key === "all"
                    ? Object.values(data.counts).reduce((a, b) => a + b, 0)
                    : data.counts[key as keyof typeof statuses])
                }
              />
            </Button>
          ))}
      </div>
      {message && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {message}
        </p>
      )}
      {q.isError ? (
        <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />
      ) : !data ? (
        <Loading label="正在查詢申請" />
      ) : (
        <section className="overflow-hidden rounded-xl border bg-white text-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  {[
                    "申請時間／編號",
                    "賣家／錢包",
                    "原申請金額",
                    "核定金額",
                    "狀態",
                    "操作",
                  ].map((h) => (
                    <th className="p-4" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.requests.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="p-4">
                      {dateTime(item.createdAt)}
                      <p className="text-xs text-slate-500">{item.id}</p>
                    </td>
                    <td className="p-4">
                      {item.sellerName}
                      <p className="text-xs text-slate-500">
                        {walletName(item)}
                      </p>
                    </td>
                    <td className="p-4 tabular-nums">
                      {amounts(item.requestedCash, item.requestedCoins)}
                    </td>
                    <td className="p-4 tabular-nums">
                      {["processing", "completed"].includes(item.status)
                        ? amounts(item.cash, item.coins)
                        : "—"}
                    </td>
                    <td className="p-4">
                      <span
                        className={`rounded-full px-2 py-1 text-xs ${item.status === "pending" ? "bg-amber-50 text-amber-800" : item.status === "processing" ? "bg-blue-50 text-blue-800" : item.status === "completed" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                      >
                        {statuses[item.status]}
                      </span>
                    </td>
                    <td className="p-4">
                      <Button
                        variant="outline"
                        onClick={() => {
                          select(item);
                          setMessage("");
                        }}
                      >
                        {item.status === "pending" ? "審核" : "查看詳情"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.requests.length && (
            <p className="p-10 text-center text-slate-500">
              目前沒有符合條件的申請
            </p>
          )}
          <footer className="flex items-center gap-3 border-t p-4">
            <span className="mr-auto">共 {data.total} 筆</span>
            <Button
              variant="outline"
              disabled={page <= 1}
              onClick={() => update("page", String(page - 1))}
            >
              上一頁
            </Button>
            {page} / {data.totalPages || 1}
            <Button
              variant="outline"
              disabled={page >= data.totalPages}
              onClick={() => update("page", String(page + 1))}
            >
              下一頁
            </Button>
          </footer>
        </section>
      )}
      {row && (
        <WalletReview
          row={row}
          close={() => select(undefined)}
          done={(msg) => {
            select(undefined);
            setMessage(msg);
          }}
        />
      )}
    </div>
  );
}
