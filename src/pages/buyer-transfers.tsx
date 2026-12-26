import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { transferPath as path, TransferReviewCount } from "@/components/transfer-review-count";

const tabs = { review: "待我審核", processing: "處理中", issues: "待查核", all: "全部紀錄" };
const labels = {
  review: "待審核",
  auto: "等待自動核准",
  approved: "已核准",
  sending: "轉帳中",
  unknown: "結果待查",
  failed: "確認未出款",
  paid: "已付款待補帳",
  completed: "已完成",
  rejected: "已駁回",
  cancelled: "已撤回",
  correction: "待補件",
};
const kinds = { compensation: "額外補償", shortage: "缺貨退回商品款", atm: "銀行轉帳退款" };
type State = keyof typeof labels;
type Transfer = {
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
  history: { actor: string; note?: string; status: State; at: string }[];
};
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
  reject: "駁回",
  return: "退回補件",
  retry: "重試模擬匯款",
  reconcile: "核對原交易並補帳",
};
const money = (n: number) => "NT$ " + n.toLocaleString("zh-TW");
const time = (s: string) => new Date(s).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });

function Review({ row, close }: { row: Transfer; close: () => void }) {
  const [note, setNote] = useState("");
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: (action: keyof typeof actions) =>
      api.request(path + "/" + row.id + "/action", {
        method: "POST",
        body: JSON.stringify({ action, note: note.trim() || undefined }),
      }),
    onSuccess: close,
    onSettled: () => cache.invalidateQueries({ queryKey: [path] }),
    retry: false,
  });
  const available = Math.max(0, Number(row.balance) - Number(row.protected));
  const additional = Math.max(0, row.amount - available);
  const action = (key: keyof typeof actions) => (
    <Button
      disabled={mutation.isPending || ((key === "return" || key === "reject") && !note.trim())}
      variant={key === "approve" || key === "retry" || key === "reconcile" ? "default" : "outline"}
      onClick={() => {
        if (window.confirm(actions[key] + " · " + money(row.amount) + "？僅更新測試帳務。"))
          mutation.mutate(key);
      }}
    >
      {actions[key]}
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
          <DialogDescription>模擬銀行，未實際匯款 · {labels[row.status]}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
          {Object.entries({
            申請編號: row.id,
            賣家: row.seller,
            買家: row.buyer,
            收款帳戶: row.destination,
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
            模擬交易序號: row.reference,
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
              <p>請核對退款金額及收款帳戶，確認未另行匯款或申請刷退。</p>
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
            <textarea
              className="rounded-md border p-3 text-sm"
              placeholder="審核說明，駁回或補件時必填，賣家可見"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex flex-wrap justify-end gap-2">
              {action("return")}
              {action("reject")}
              {action("approve")}
            </div>
          </>
        )}
        {row.status === "failed" && action("retry")}
        {(row.status === "unknown" || (row.status === "paid" && !row.dueAt)) && action("reconcile")}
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
  const [tab, setTab] = useState("review");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Transfer>();
  const query = useQuery({
    queryKey: [path, tab, search, page],
    queryFn: ({ signal }) =>
      api.request<{ items: Transfer[]; hasMore: boolean }>(
        path + "?" + new URLSearchParams({ tab, search, page: String(page) }),
        { signal },
      ),
    refetchInterval: 2500,
  });
  const rows = query.data?.items ?? [];
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">轉帳管理</h2>
        <p className="mt-1 text-sm text-slate-500">
          僅供測試 · 模擬銀行不會匯出真實款項。所有轉帳均須人工核准。退款工作台的銀行轉帳核准後，模擬轉帳約需 5 秒。
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {Object.entries(tabs).map(([key, title]) => (
          <Button
            key={key}
            variant={tab === key ? "default" : "outline"}
            onClick={() => {
              setPage(1);
              setTab(key);
            }}
          >
            {title}
            {key === "review" && <TransferReviewCount />}
          </Button>
        ))}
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
              {["申請時間", "用途", "賣家 → 買家", "金額", "核准方式", "狀態", "操作"].map((x) => (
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
                <td className="p-4">{kinds[row.kind]}</td>
                <td className="p-4">
                  {row.seller} → {row.buyer}
                </td>
                <td className="p-4 font-semibold tabular-nums">{money(row.amount)}</td>
                <td className="p-4">{approvalMethod(row)}</td>
                <td className="p-4">{labels[row.status]}</td>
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
      <div className="flex items-center justify-end gap-3">
        <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
          上一頁
        </Button>
        {page}
        <Button variant="outline" disabled={!query.data?.hasMore} onClick={() => setPage(page + 1)}>
          下一頁
        </Button>
      </div>
      {selected && (
        <Review
          row={rows.find((r) => r.id === selected.id) ?? selected}
          close={() => setSelected(undefined)}
        />
      )}
    </div>
  );
}
