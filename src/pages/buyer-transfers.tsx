import { rounded } from "@/lib/format";
import { Pagination, RefreshButton } from "@/components/list-controls";
import { StatusTabs, type Counts } from "@/components/status-count";
import { useQueueStatus } from "@/lib/use-queue-status";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { transferPath as path } from "@/components/transfer-review-count";

const tabs = { review: "待我處理", processing: "處理中", issues: "待查核", all: "全部紀錄" };
const labels = {
  review: "待審核",
  auto: "等待自動核准",
  approved: "已核准",
  waiting_capture: "等待關帳",
  sending: "處理中",
  unknown: "結果待查",
  failed: "確認未出款",
  paid: "已付款待補帳",
  completed: "已完成",
  rejected: "已駁回",
  cancelled: "已撤回",
  correction: "待補件",
};
const kinds = { compensation: "額外補償", shortage: "缺貨退回商品款", atm: "退貨退款" };
type State = keyof typeof labels;
type Transfer = {
  split?: { peerId: string; peerStatus: State; peerMethod: "credit" | "bank"; total: number; bankAmount: number };
  method?: "credit" | "bank";
  id: string;
  status: State;
  amount: number;
  buyer: string;
  seller: string;
  destination: string;
  product?: string;
  lines?: { refundId: string; product: string; variant?: string; quantity: number; amount: number }[];
  quantity?: number;
  shippingAmount?: string | null;
  reason: string;
  tradeNo?: string;
  orderId?: string;
  deliveryId?: string;
  refundId?: string;
  kind: keyof typeof kinds;
  createdAt: string;
  reference?: string;
  debt: string;
  balance: string;
  protected: string;
  dueAt?: string;
  canReopenCard?: boolean;
  history: { route?: string; actor: string; note?: string; status: State; at: string }[];
};
function waitingForPeer(row: Transfer) {
  return row.status === "paid" && row.split && row.split.peerStatus !== "paid";
}

function approvalMethod(row: Transfer) {
  // A manual retry also records "approved". Keep the original approval method.
  const lastReview = row.history.map(entry => entry.status).lastIndexOf("review");
  const approval = row.history.slice(lastReview + 1).find(entry => entry.status === "approved");
  if (!approval?.actor) return <span className="text-slate-500">未核准</span>;
  return approval.actor === "system"
    ? <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">自動核准</span>
    : <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">人工核准</span>;
}

const actions = {
  approve: "核准並排入轉帳",
  switch_bank: "改為銀行轉帳",
  reopen_card: "確認未退款，退回待審核",
  reject: "駁回",
  return: "退回補件",
  retry: "重試模擬匯款",
  reconcile: "核對原交易並補帳",
};
const money = (n: number) => "NT$ " + n.toLocaleString("zh-TW");
const time = (s: string) => new Date(s).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });

type WireDetails = {
  bankCode: string;
  bankName: string | null;
  bankAccount: string;
  bankAccountName: string | null;
  amount: number;
  manual: boolean;
};

function WireRecipient({ row, manual, setBlocked }: { row: Transfer; manual: boolean; setBlocked: (blocked: boolean) => void }) {
  // Keep the unmasked account out of the shared transfer list and query cache.
  const [details, setDetails] = useState<WireDetails>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function reveal() {
    setLoading(true);
    setBlocked(true);
    setError("");
    try {
      const recipient = await api.request<WireDetails>(path + "/" + row.id + "/wire-details", { cache: "no-store" });
      if (recipient.amount !== row.amount || recipient.manual !== manual) {
        throw new Error("金額或匯款模式不符，請重新整理後再核對。");
      }
      setDetails(recipient);
      setBlocked(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "無法取得收款資料");
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{manual ? "人工匯款資料" : "模擬轉帳資料"}</h3>
        <Button type="button" size="sm" variant="outline" disabled={loading}
          onClick={() => details ? setDetails(undefined) : void reveal()}>
          {loading ? "核對中…" : details ? "隱藏收款資料" : "查看完整收款資料"}
        </Button>
      </div>
      {details && (
        <dl className="grid grid-cols-[5rem_1fr] gap-y-1">
          <dt className="text-slate-500">收款銀行</dt>
          <dd>{details.bankCode} {details.bankName}</dd>
          <dt className="text-slate-500">戶名</dt>
          <dd className="break-all">{details.bankAccountName
            ? <><span className="select-all font-semibold">{details.bankAccountName}</span> <span className="text-xs text-slate-500">（買家填寫）</span></>
            : <span className="text-amber-800">尚未提供</span>}</dd>
          <dt className="text-slate-500">收款帳號</dt>
          <dd className="select-all break-all font-mono font-semibold">{details.bankAccount}</dd>
          <dt className="text-slate-500">匯款金額</dt>
          <dd className="font-semibold">{money(details.amount)}</dd>
        </dl>
      )}
      {error ? <p role="alert" className="text-red-700">{error} 請勿匯款。</p> :
        <p className="text-amber-800">{manual
          ? "請核對帳號及金額，確認尚未付款後再匯款。銀行確認成功後才可核准，結果不明時請勿重匯。"
          : "僅供測試，請勿實際匯款。"}</p>}
    </section>
  );
}

function Review({ row, close }: { row: Transfer; close: () => void }) {
  const [blocked, setBlocked] = useState(false);
  const [wired, setWired] = useState(false);
  const manual = __API_ENV__ === "stg" && row.method === "bank";
  const [note, setNote] = useState("");
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: (action: keyof typeof actions) =>
      api.request(path + "/" + row.id + "/action", {
        method: "POST",
        body: JSON.stringify({ action, expectedMethod: row.method, historyLength: row.history.length, wireConfirmed: manual && action === "approve" && wired ? true : undefined, note: note.trim() || undefined }),
      }),
    onSuccess: close,
    onSettled: () => cache.invalidateQueries({ queryKey: [path] }),
    retry: false,
  });
  const available = Math.max(0, Number(row.balance) - Number(row.protected));
  const additional = Math.max(0, row.amount - available);
  const card = row.method === "credit";
  const canReject = !row.split || ["review", "auto", "correction", "approved", "failed"].includes(row.split.peerStatus);
  const waitingSince = [...row.history].reverse().find(e => e.status === "waiting_capture")?.at;
  const actionLabel = (key: keyof typeof actions) => row.split && key === "reject" ? "駁回兩筆申請"
    : row.split && card && key === "reconcile" && row.status === "unknown" ? "確認此筆已刷退"
    : manual && key === "approve" ? "確認已匯款並核准"
    : card && key === "reconcile" && row.status === "unknown" ? "確認已退款，補帳結案"
    : card && key === "approve" ? "核准原卡刷退"
    : card && key === "retry" ? "重試模擬刷退" : actions[key];
  const action = (key: keyof typeof actions) => (
    <Button
      disabled={mutation.isPending || (key === "approve" && (blocked || (manual && !wired))) || ((key === "switch_bank" || key === "reopen_card" || key === "return" || key === "reject" || (card && key === "reconcile" && row.status === "unknown")) && !note.trim())}
      variant={key === "approve" || key === "retry" || key === "reconcile" ? "default" : "outline"}
      onClick={() => {
        if (window.confirm(actionLabel(key) + " · " + money(row.amount) + "？" +
          (key === "switch_bank" ? "請確認原卡無法刷退且尚未退款。變更後須重新核對收款資料並核准。"
            : key === "reopen_card" ? "僅限已向綠界確認未退款。系統會再次查核，通過後只退回待審核，不會出款。"
            : key !== "approve" ? "" : manual ? "請確認銀行已匯款成功。系統只會登記入帳，不會再次匯款。"
            : __API_ENV__ === "stg" ? "將送出綠界正式刷退。" : card ? "將送出綠界測試環境刷退。" : "僅更新測試帳務。")))
          mutation.mutate(key);
      }}
    >
      {actionLabel(key)}
    </Button>
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {kinds[row.kind]} · {money(row.amount)}
          </DialogTitle>
          <DialogDescription>{manual ? "人工匯款登記" : card ? (__API_ENV__ === "stg" ? "綠界正式刷退" : row.history[0]?.route === "sandbox" ? "綠界測試環境刷退" : "歷史模擬刷退") : "模擬銀行，未實際匯款"} · {waitingForPeer(row) ? "已付款，待另一筆付款" : labels[row.status]}</DialogDescription>
        </DialogHeader>
        {row.split && (
          <div className="space-y-1 rounded-lg bg-blue-50 p-3 text-sm text-blue-950">
            <p className="font-semibold">分筆退款合計 {money(row.split.total)}，本筆 {money(row.amount)}</p>
            <p>另一筆為{row.kind === "atm" ? "額外補償" : "退貨退款"}（{row.split.peerMethod === "credit" ? "原卡刷退" : "銀行轉帳"}）
              {money(row.split.total - row.amount)} · {row.split.peerStatus === "paid" ? "已付款" : labels[row.split.peerStatus]}</p>
            <p className="break-all text-xs">關聯申請編號 {row.split.peerId}</p>
            <p>請分別核對兩筆付款。兩筆都付款成功後，系統會一併結案。</p>
          </div>
        )}
        {row.orderId && (
          <a className="text-sm text-blue-700 underline" href={`/orders?orderId=${row.orderId}`} target="_blank" rel="noreferrer">
            查看原運單與運費退款紀錄
          </a>
        )}
        <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
          {Object.entries({
            申請編號: row.id,
            賣家: row.seller,
            買家: row.buyer,
            退款方式或收款帳戶: row.destination,
            申請原因: row.reason,
            訂單編號: row.tradeNo,
            訂單ID: row.orderId,
            運單ID: row.deliveryId,
            ...(!row.lines?.length && {
              退款ID: row.refundId,
              關聯商品: row.product && row.product + " × " + row.quantity,
            }),
            ...(row.kind === "shortage" && Number(row.shippingAmount) > 0
              ? {
                  商品退款: money(row.amount - Number(row.shippingAmount)),
                  原運費退款: money(Number(row.shippingAmount)),
                }
              : {}),
            ...(manual ? { 系統登記序號: row.reference } : { 模擬交易序號: row.reference }),
          }).map(
            ([key, value]) =>
              value && (
                <div key={key} className="contents">
                  <dt className="text-slate-500">{key}</dt>
                  <dd className="break-all">{value}</dd>
                </div>
              ),
          )}
        </dl>
        {!!row.lines?.length && (
          <section className="divide-y rounded-lg border px-3 text-sm">
            {row.lines.map((line) => (
              <div key={line.refundId} className="py-2">
                <div className="flex justify-between gap-3">
                  <span>
                    {[line.product, line.variant].filter(Boolean).join(" · ")} × {line.quantity}
                  </span>
                  <strong>{money(line.amount)}</strong>
                </div>
                <p className="break-all text-xs text-slate-500">退款 ID　{line.refundId}</p>
              </div>
            ))}
          </section>
        )}
        {row.status === "waiting_capture" && waitingSince && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            已等待 {Math.max(0, Math.floor((Date.now() - Date.parse(waitingSince)) / 60000))} 分鐘。系統每 30 分鐘查詢綠界，可刷退時自動執行。滿 48 小時仍未關帳會轉回待審核。
          </p>
        )}
        {row.status === "review" && row.method === "bank" && (
          <WireRecipient key={row.id + row.destination + row.history.length} row={row} manual={manual} setBlocked={setBlocked} />
        )}
        {row.status === "review" && (
          <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
            <p>
              可抵扣收益 {money(available)}　既有欠款 {money(Number(row.debt))}
            </p>
            {row.kind === "compensation" ? (
              <p className={additional > 0 ? "font-semibold text-amber-800" : ""}>
                補償全額由賣家負擔，預估新增欠款 {money(additional)}
              </p>
            ) : row.kind === "atm" ? (
              <p>請核對退款方式、金額及收款資料，確認未另行匯款或申請刷退。</p>
            ) : (
              <p>依原銷售分錄沖回商品收益及金幣。請先確認缺貨項目未寄出。</p>
            )}
            <p>餘額不足仍可核准，未來收益將優先抵扣欠款。</p>
          </div>
        )}
        <section className="space-y-2">
          <h3 className="font-semibold">處理歷程</h3>
          {row.history.map((e, index) => (
            <div key={index} className="border-l-2 border-slate-200 pl-3 text-sm">
              {labels[e.status]} · {time(e.at)}
              <p className="break-all text-xs text-slate-500">
                {e.actor} {e.note}
              </p>
            </div>
          ))}
        </section>
        {row.status === "review" && (
          <>
            {manual && <label className="flex gap-2 rounded-lg bg-amber-50 p-3 text-amber-900">
              <input type="checkbox" checked={wired} onChange={event => setWired(event.target.checked)} />
              我已核對收款帳戶並完成銀行匯款 {money(row.amount)}，確認交易成功。核准只會登記，不會再次匯款。
            </label>}
            <textarea
              className="rounded-md border p-3 text-sm"
              placeholder="補件、駁回或改匯款請填原因。賣家可見，勿填帳號等個資"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex flex-wrap justify-end gap-2">
              {card && action("switch_bank")}
              {action("return")}
              {canReject && action("reject")}
              {action("approve")}
            </div>
          </>
        )}
        {card && row.status === "correction" && <>
          <textarea className="rounded-md border p-3" value={note} maxLength={500}
            placeholder="確認原卡無法刷退且未退款後，填寫改匯款原因（賣家可見）"
            onChange={e => setNote(e.target.value)} />
          {action("switch_bank")}
        </>}
        {card && row.status === "unknown" && (row.dueAt ? <p>待系統更新，請稍後重新查核。</p> : <>
          <p className="text-sm text-amber-800">請先向綠界確認退款結果。確認未退款後可退回待審核，再決定原卡刷退或改為銀行轉帳。結果不明時請勿操作。</p>
          <textarea className="rounded-md border p-3" value={note} maxLength={500}
            placeholder="填寫查核依據（賣家可見，勿填個資）"
            onChange={e => setNote(e.target.value)} />
          {row.canReopenCard ? action("reopen_card") : <p>缺少交易比對資料，無法退回待審核。</p>}
        </>)}
        {row.status === "failed" && action("retry")}
        {((row.status === "unknown" && !row.dueAt) || (row.status === "paid" && !row.dueAt && !waitingForPeer(row))) && action("reconcile")}
        {mutation.error && (
          <p role="alert" className="text-red-700">
            {mutation.error.message}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function BuyerTransfersPage() {
  const [tab, setTab] = useQueueStatus(tabs, "review");
  const [search, setSearch] = useState("");
  const [size, setSize] = useState(20);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Transfer>();
  const query = useQuery({
    queryKey: [path, tab, search, page, size],
    queryFn: ({ signal }) =>
      api.request<{ items: Transfer[]; hasMore: boolean; counts?: Counts }>(
        path + "?" + new URLSearchParams({ tab, search, page: String(page), limit: String(size) }),
        { signal },
      ),
    refetchInterval: 2500,
  });
  const rows = query.data?.items ?? [];
  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">轉帳管理</h2><RefreshButton queries={[query]} /></div>
        <p className="mt-1 text-sm text-slate-500">
          {__API_ENV__ === "stg"
            ? "銀行轉帳請先人工匯款成功再核准。信用卡核准後會送出綠界正式刷退。"
            : "原卡刷退使用綠界測試環境，銀行轉帳使用模擬銀行。兩者均須人工核准，不會移動真實款項。"}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusTabs label="轉帳狀態" tabs={tabs} active={tab} counts={query.data?.counts}
          onChange={key => { setPage(1); setTab(key); }} />
        <input
          type="search"
          placeholder="搜尋單號、賣家或買家"
          className="ml-auto rounded-lg border bg-white px-3 py-2 text-sm"
          value={search}
          onChange={(e) => {
            setPage(1);
            setSearch(e.target.value);
          }}
        />
      </div>
      {query.error && <p role="alert">{query.error.message}</p>}
      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              {["申請時間", "用途", "退款方式", "賣家 → 買家", "金額", "核准方式", "狀態", "操作"].map((x) => (
                <th key={x} className="p-4">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="p-4">
                  {time(row.createdAt)}
                  <p className="text-xs text-slate-500">{row.tradeNo || row.id.slice(0, 8)}</p>
                </td>
                <td className="p-4">{kinds[row.kind]}{row.split && <p className="text-xs text-blue-700">分筆退款</p>}</td>
                <td className="p-4">{row.method === "credit" ? "原卡刷退" : "銀行轉帳"}</td>
                <td className="p-4">
                  {row.seller} → {row.buyer}
                </td>
                <td className="p-4 font-semibold tabular-nums">{"NT$ " + rounded(row.amount)}</td>
                <td className="p-4">{approvalMethod(row)}</td>
                <td className="p-4">{waitingForPeer(row) ? "已付款，待另一筆付款" : labels[row.status]}</td>
                <td className="p-4">
                  <Button variant="outline" onClick={() => setSelected(row)}>
                    {row.status === "review" ? "審核" : "詳情"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && !query.error && (
          <p className="p-10 text-center text-slate-500">
            {query.isLoading ? "載入中…" : "沒有符合的轉帳申請"}
          </p>
        )}
      </div>
      <Pagination total={query.data?.counts?.[tab] ?? rows.length} page={page} size={size} onPage={setPage} onSize={setSize} />
      {selected && (
        <Review
          key={selected.id}
          row={rows.find((r) => r.id === selected.id) ?? selected}
          close={() => setSelected(undefined)}
        />
      )}
    </div>
  );
}
