import { StatusTabs, type Counts } from "@/components/status-count";
import { useQueueStatus } from "@/lib/use-queue-status";
import { exceptionQueue } from "@/lib/exception-queue";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, RefreshCw, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorPanel, Loading } from "@/components/feedback";

const shipmentLabels: Record<string, string> = {
  pending: "待出貨", shipped: "已出貨", ready_for_pickup: "待買家取件",
  delivered: "已送達", returned: "已退回", cancelled: "已取消",
  exception: "物流異常", unknown: "狀態不明", creating: "退貨物流建立中",
  code_ready: "退貨寄件代碼已建立", in_transit: "退貨包裹運送中",
  awaiting_seller_pickup: "已到店，待賣家取件", received: "賣家已取件", failed: "退貨物流異常",
};

const queue = (delivery: boolean) =>
  delivery ? "/api/admin/delivery-exceptions" : "/api/admin/payment-exceptions";
const source = (row: Case) =>
  ({
    query: "系統查詢",
    callback: "綠界回呼",
    buyer: "買家回報",
    settlement: "入帳",
    return: "退貨",
    outbound: "出貨",
  })[row.source] ?? row.source;
type Case = {
  id: string;
  orderId: string;
  attemptId: string;
  buyer: string | null;
  method: "Credit" | "ATM";
  source: string;
  category?: string;
  reversibleSubsidy?: number;
  reversibleRefundShipping?: number;
  assigneeId?: string;
  history?: { actor: string; at: string; note: string }[];
  orderStatus: string;
  tracking?: { status: string; providerCode: string | null; lastPolledAt: string | null } | null;
  tradeNo: string;
  merchantTradeNo: string;
  amount: number;
  detectedAt: string;
  resolvedAt: string | null;
  resolution: string | null;
};
type Result = { counts?: Counts; items: Case[]; total: number; pageSize: number };
const tabs = { new: "待我處理", open: "未結案", assigned: "處理中", resolved: "已結案", all: "全部" };
const date = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const time = (s: string) => date.format(new Date(s));
const money = (n: number) => "NT$ " + n.toLocaleString("zh-TW");
const reason = (row: Case) =>
  row.category === "關單後收到付款"
    ? row.category + (row.orderStatus === "expired" ? "（逾期）" : "（取消）")
    : (row.category ?? (row.orderStatus === "expired" ? "訂單已逾期" : "訂單已取消"));
const method = (row: Case) => (row.method === "ATM" ? "ATM" : "信用卡");
const field =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-2 focus:outline-slate-500";

function Review({
  delivery,
  row,
  close,
  done,
}: {
  delivery: boolean;
  row: Case;
  close: () => void;
  done: () => void;
}) {
  const endpoint = queue(delivery);
  const [outcome, setOutcome] = useState("");
  const [reverse, setReverse] = useState(false);
  const [evidence, setEvidence] = useState("");
  const shippingTotal = Number(((row.reversibleSubsidy ?? 0) + (row.reversibleRefundShipping ?? 0)).toFixed(2));
  const credit = delivery && outcome === "handled" && reverse && shippingTotal;
  const needsEvidence = Boolean(credit && !evidence.trim());
  const [notes, setNotes] = useState("");
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: () =>
      api.request(endpoint + "/" + row.id + "/resolve", {
        method: "POST",
        body: JSON.stringify({
          outcome, notes: notes.trim(),
          ...(credit && { subsidyReversal: { amount: credit, evidence: evidence.trim() } }),
        }),
      }),
    onSuccess: () => {
      done();
      void cache.invalidateQueries({ queryKey: [endpoint] });
    },
    onError: () => {
      void cache.invalidateQueries({ queryKey: [endpoint] });
    },
    retry: false,
  });
  const action = useMutation({
    mutationFn: (kind: "claim" | "note" | "query") =>
      api.request<{ status?: string }>(endpoint + "/" + row.id + "/" + kind, {
        method: "POST",
        body: JSON.stringify(kind === "note" ? { notes: notes.trim() } : {}),
      }),
    onSuccess: (_, kind) => {
      if (kind !== "query") {
        void cache.invalidateQueries({ queryKey: [endpoint] });
        close();
      }
    },
    retry: false,
  });
  const conflict = mutation.error instanceof ApiError && mutation.error.status === 409;
  const details = [
    ["買家", row.buyer || "未提供"],
    ["訂單狀態", row.orderStatus],
    ...(delivery && row.tracking ? [
      ["最新物流狀態", shipmentLabels[row.tracking.status] ?? row.tracking.status],
      ["綠界狀態碼", row.tracking.providerCode || "尚未取得"],
      ["上次輪詢", row.tracking.lastPolledAt ? time(row.tracking.lastPolledAt) : "尚無輪詢紀錄"],
    ] : []),
    ["異常類型", reason(row)],
    ["處理人", row.assigneeId ?? "未認領"],
    ["偵測時間", time(row.detectedAt)],
    ["偵測來源", source(row)],
    ["訂單 ID", row.orderId],
    ["特店交易編號", row.merchantTradeNo],
    [delivery ? "綠界物流編號" : "綠界交易編號", row.tradeNo || "尚未取得"],
    [delivery ? "物流紀錄 ID" : "付款嘗試 ID", row.attemptId],
    ["異常紀錄 ID", row.id],
  ];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {row.resolvedAt ? "結案紀錄" : delivery ? "核對物流異常" : "核對付款異常"}
          </DialogTitle>
          <DialogDescription>
            {delivery ? source(row) : method(row) + " · " + money(row.amount)} · 台灣時間
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl bg-slate-50 p-4 text-sm">
          {details.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-slate-500">{key}</dt>
              <dd className="break-all select-all">{value}</dd>
            </div>
          ))}
        </dl>
        {row.history?.map((h, i) => (
          <p className={h.actor === "買家" ? "rounded-lg bg-muted p-3 text-sm font-medium" : "break-all text-sm"} key={i}>
            {h.actor === "買家" && <strong className="block mb-1">買家提供的轉帳資訊（待核對）</strong>}
            {time(h.at)} · {h.actor} · {h.note}
          </p>
        ))}
        {!row.resolvedAt && (
          <div className="flex flex-wrap gap-2">
            {!row.assigneeId && (
              <Button disabled={action.isPending} onClick={() => action.mutate("claim")}>
                認領案件
              </Button>
            )}
            <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate("query")}>
              查詢綠界狀態
            </Button>
            <Button
              variant="outline"
              disabled={!notes.trim() || action.isPending}
              onClick={() => action.mutate("note")}
            >
              儲存下方備註並繼續處理
            </Button>
            {action.data?.status && <p className="w-full">綠界查詢結果　{action.data.status}</p>}
            {action.isError && <p role="alert">操作失敗，請重新整理並確認案件狀態。</p>}
          </div>
        )}
        {row.resolvedAt ? (
          <section>
            <h3 className="text-sm font-semibold">已於 {time(row.resolvedAt)} 結案</h3>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{row.resolution}</p>
          </section>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (outcome && notes.trim() && !needsEvidence && !mutation.isPending && !conflict) mutation.mutate();
            }}
          >
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              {credit
                ? `結案將退回賣家運費 ${money(credit)}，不會再次退款給買家，也不會取消綠界運單。`
                : "請先完成核對與後續處理。結案只會儲存紀錄，不會退款、出貨或重啟訂單。儲存後無法修改。"}
            </p>
            <label className="block text-sm font-medium">
              處理結果
              <select
                required
                className={field + " mt-1"}
                value={outcome}
                onChange={(e) => { setOutcome(e.target.value); setReverse(false); }}
              >
                <option value="">請選擇</option>
                {delivery ? (
                  <option value="handled">物流已處理</option>
                ) : (
                  <>
                    <option value="refunded">已退款</option>
                    <option value="fulfilled">已人工履約</option>
                  </>
                )}
                <option value="other">其他</option>
              </select>
            </label>
            {delivery && shippingTotal > 0 && (
              <div className="space-y-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm">
                <p className="font-semibold">可退回賣家運費　{money(shippingTotal)}</p>
                <p>賣家運費補貼 {money(row.reversibleSubsidy ?? 0)} ＋ 原運費退款扣款 {money(row.reversibleRefundShipping ?? 0)}</p>
                <p>請核對綠界帳單或客服回覆。運單顯示待出貨或已取消，仍需確認未收費。</p>
                {outcome !== "handled" ? <p>選擇「物流已處理」後可勾選退回運費。</p> : (
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-1" checked={reverse} onChange={e=>setReverse(e.target.checked)} />
                    已確認綠界未收費，結案時退回賣家運費
                  </label>
                )}
                {!!credit && <label className="block">未收費依據
                  <input className={field + " mt-1 bg-white"} required maxLength={500} value={evidence}
                    onChange={e=>setEvidence(e.target.value)} placeholder="填寫對帳日期、帳單編號或客服確認紀錄" />
                </label>}
              </div>
            )}
            <label className="block text-sm font-medium">
              處理備註
              <textarea
                className={field + " mt-1"}
                rows={3}
                maxLength={1000}
                required
                placeholder="填寫處理經過或退款單號，請勿輸入卡號或帳戶資料"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            {mutation.isError && (
              <p role="alert" className="text-sm text-red-700">
                {conflict
                  ? credit ? "案件狀態、處理人或補貼資格已變更，請關閉視窗重新核對。" : "此筆異常已結案或由其他管理員處理，請關閉視窗查看最新紀錄。"
                  : "無法確認結案結果，請重新整理後再核對。"}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" type="button" disabled={mutation.isPending} onClick={close}>
                取消
              </Button>
              <Button type="submit" disabled={!outcome || !notes.trim() || needsEvidence || mutation.isPending || conflict}>
                {mutation.isPending ? "儲存中…" : credit ? `退回 ${money(credit)} 並結案` : "確認結案"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function PaymentExceptionsPage({ delivery = false }: { delivery?: boolean } = {}) {
  const endpoint = queue(delivery);
  const [status, setStatus] = useQueueStatus(tabs, "new");
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Case | null>(null);
  const [message, setMessage] = useState("");
  const query = useQuery(exceptionQueue<Result>(endpoint, status, page, search));
  const { data } = query;
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{delivery ? "物流異常" : "付款異常"}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {delivery
              ? "核對出貨、退貨與取消後寄件紀錄。"
              : "綠界確認付款並完成入帳後，系統會自動結案買家申請的查核。其他異常請人工核對。"}
          </p>
        </div>
        <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
          <RefreshCw className={query.isFetching ? "animate-spin" : ""} />
          重新整理
        </Button>
      </div>
      {message && (
        <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </p>
      )}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <StatusTabs label="異常狀態" tabs={tabs} active={status} counts={data?.counts}
            onChange={key => { setStatus(key); setPage(1); setMessage(""); }} />
          <form
            className="flex w-full gap-2 sm:w-96"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(input.trim());
              setPage(1);
              setMessage("");
            }}
          >
            <input
              type="search"
              aria-label="搜尋訂單或交易編號"
              placeholder="訂單 ID、特店或綠界交易編號"
              className={field}
              maxLength={100}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (!e.target.value) {
                  setSearch("");
                  setPage(1);
                }
              }}
            />
            <Button type="submit" variant="outline" className="h-auto">
              <Search />
              搜尋
            </Button>
          </form>
        </div>
        {query.isPending ? (
          <Loading label="正在查詢異常" />
        ) : query.isError ? (
          <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          data && (
            <>
              {!data.items.length ? (
                <div className="grid justify-items-center gap-2 py-16 text-slate-500">
                  {search ? <Search /> : <CircleCheck />}
                  <p>
                    {search
                      ? "查無符合的異常"
                      : page > 1
                        ? "此頁已無紀錄"
                        : status === "open"
                          ? "目前沒有待處理的異常"
                          : "目前沒有紀錄"}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.items.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-sm"
                    >
                      <div className="min-w-0 flex-1 basis-56">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={
                              row.resolvedAt
                                ? "rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800"
                                : "rounded bg-amber-50 px-2 py-1 text-xs text-amber-800"
                            }
                          >
                            {row.resolvedAt ? "已結案" : row.assigneeId ? "處理中" : "待處理"}
                          </span>
                          <strong className="break-all">{row.buyer || "未提供姓名"}</strong>
                          <span>{reason(row)}</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {time(row.detectedAt)} 偵測 · {source(row)}
                        </p>
                      </div>
                      <div className="grow basis-56 break-all text-slate-600">
                        <p>特店 {row.merchantTradeNo}</p>
                        <p>綠界 {row.tradeNo}</p>
                      </div>
                      <div className="text-right">
                        <strong className="tabular-nums">{delivery ? "物流編號" : money(row.amount)}</strong>
                        <p className="text-xs text-slate-500">
                          {delivery ? row.tradeNo || "尚未取得" : method(row)}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setSelected(row);
                          setMessage("");
                        }}
                      >
                        {row.resolvedAt ? "查看紀錄" : delivery ? "核對物流" : "核對款項"}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <footer className="flex items-center justify-between border-t border-slate-100 p-4 text-sm text-slate-500">
                共 {data.total} 筆 · 第 {page} 頁
                <div className="flex gap-2">
                  <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
                    上一頁
                  </Button>
                  <Button
                    variant="outline"
                    disabled={page * data.pageSize >= data.total}
                    onClick={() => setPage(page + 1)}
                  >
                    下一頁
                  </Button>
                </div>
              </footer>
            </>
          )
        )}
      </section>
      {selected && (
        <Review
          delivery={delivery}
          row={delivery ? data?.items.find(item => item.id === selected.id) ?? selected : selected}
          close={() => setSelected(null)}
          done={() => {
            setSelected(null);
            setMessage("已儲存結案紀錄。");
            if ((status === "open" || status === "new") && page > 1 && data?.items.length === 1) setPage(page - 1);
          }}
        />
      )}
    </div>
  );
}
