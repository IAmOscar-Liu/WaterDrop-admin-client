import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ListOrdered, ReceiptText, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { useClampPage, useSellerView } from "@/lib/seller-view";
import { dateTime } from "@/lib/format";
import { ErrorPanel, Loading } from "./feedback";
import { Pagination } from "./list-controls";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

const endpoint = "/api/admin/seller-earnings/";
const titles = { orders: "訂單拆帳明細", transactions: "收益交易紀錄" };
type Report = keyof typeof titles;
type Totals = { gross: string; commission: string; shipping: string; netCash: string; netCoins: string };
type Summary = Totals & {
  coverageStart: string | null; asOf: string; accountingWarnings: { orderId: string }[];
  walletBalance: string; lockedBalance: string; advertisementSpend: string; convertedCoins: string;
  cashBalance: string; coinBalance: string; releasedCash: string; releasedCoins: string;
  pendingCash: string; pendingCoins: string; reservedCash: string; reservedCoins: string;
  withdrawableCash: string; withdrawableCoins: string; withdrawableAmount: string;
  captureReservedAmount: string; transferBlocked: boolean; debt: string;
};
type Order = Totals & {
  orderId: string; merchantTradeNo: string | null; latest: string; extraRefund: string;
};
type Entry = {
  id: string; createdAt: string; type: string; cash: string; coinValue: string;
  detail: { orderId?: string; reason?: string; refundId?: string; requestId?: string; shipmentKey?: string;
    shipmentId?: string; cash?: string; coinValue?: string };
};
type Page = { total: number } & ({ orders: Order[] } | { transactions: Entry[] });
const labels: Record<string, string> = {
  sale: "商品銷售（扣費後）", refund: "退款", shipping: "超商運費補貼", shipping_credit: "宅配運費收入",
  return_freight: "退貨運費", shipping_reversal: "退回運費補貼", adjustment: "收益調整",
  release: "收益解鎖", withdrawal: "提領",
};

// Ledger coinValue is denominated in TWD. Shift decimal digits without rounding through Number.
function format(value?: string, toCoins = false) {
  if (value == null) return "—";
  const [whole, fraction = ""] = String(value).replace(/^-/, "").split(".");
  const digits = toCoins ? whole + (fraction[0] || "0") : whole;
  const rest = fraction.slice(toCoins ? 1 : 0).replace(/0+$/, "");
  return (String(value).startsWith("-") ? "−" : "") + BigInt(digits).toLocaleString("zh-TW") + (rest && "." + rest);
}

const presets = ["今日", "近 7 天", "近 30 天", "全部"] as const;
type Preset = typeof presets[number];
type Dates = { preset?: Preset; startAt?: string; endAt?: string };
const emptyDraft = { start: "", end: "" };

function presetDates(preset: Preset): Dates {
  if (preset === "全部") return { preset };
  const now = new Date();
  const today = new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
  const start = new Date(today + "T00:00:00+08:00");
  const days = preset === "今日" ? 1 : preset === "近 7 天" ? 7 : 30;
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { preset, startAt: start.toISOString(), endAt: now.toISOString() };
}

const presetKeys: Record<Preset, string> = { "今日": "today", "近 7 天": "7d", "近 30 天": "30d", "全部": "all" };

function rangeKey(dates: Dates) {
  if (dates.preset) return presetKeys[dates.preset];
  return (dates.startAt?.slice(0, 10) ?? "") + ".." + (dates.endAt?.slice(0, 10) ?? "");
}

function readRange(key: string | null): Dates | undefined {
  const preset = presets.find(p => presetKeys[p] === key);
  if (preset) return presetDates(preset);
  const parts = key?.split("..");
  if (!parts || parts.length !== 2) return;
  const [start, end] = parts;
  if ((!start && !end) || (start && end && start > end)) return;
  for (const day of parts) {
    if (!day) continue;
    const time = Date.parse(day + "T00:00:00Z");
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day) return;
  }
  return customDates(start, end);
}

function customDates(start: string, end: string): Dates {
  return {
    startAt: start ? start + "T00:00:00.000+08:00" : undefined,
    endAt: end ? end + "T23:59:59.999+08:00" : undefined,
  };
}

function period({ preset, startAt, endAt }: Dates) {
  if (preset) return preset;
  const start = startAt?.slice(0, 10);
  const end = endAt?.slice(0, 10);
  return start && end ? start + " 至 " + end : start ? start + " 起" : "截至 " + end;
}
function queryFor(sellerId: string, dates: Dates) {
  const params = new URLSearchParams({ sellerId });
  if (dates.startAt) params.set("startAt", dates.startAt);
  if (dates.endAt) params.set("endAt", dates.endAt);
  return params;
}

// Round overview values directly from decimal strings. Reports retain ledger precision.
function rounded(value?: string) {
  if (value == null) return "—";
  const [whole, fraction = ""] = String(value).replace(/^-/, "").split(".");
  const magnitude = BigInt(whole) + (fraction[0] >= "5" ? 1n : 0n);
  const sign = String(value).startsWith("-") && magnitude !== 0n ? "−" : "";
  return sign + magnitude.toLocaleString("zh-TW");
}

function Metrics({ fields }: { fields: [string, string][] }) {
  return <dl className="flex flex-wrap gap-y-3 rounded-xl border bg-slate-50/70 py-3">
    {fields.map(([label, value]) => <div key={label} className="min-w-32 flex-1 px-4">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 break-all text-base font-semibold tabular-nums">{rounded(value)}</dd>
    </div>)}
  </dl>;
}

function Balances({ data: d }: { data: Summary }) {
  const rows = [
    ["收益餘額", d.cashBalance, d.coinBalance], ["待解鎖", d.pendingCash, d.pendingCoins],
    ["已解鎖", d.releasedCash, d.releasedCoins], ["提領保留", d.reservedCash, d.reservedCoins],
    ["可提領", d.withdrawableCash, d.withdrawableCoins],
  ];
  return <section className="space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="font-semibold">收益錢包 · 目前餘額</h3>
      <strong className="text-emerald-800">可提領合計 NT$ {rounded(d.withdrawableAmount)}</strong>
    </div>
    <table className="w-full text-right tabular-nums">
      <thead className="text-xs text-slate-500"><tr><th className="py-2 text-left">項目</th><th>現金（元）</th><th>金幣（個）</th></tr></thead>
      <tbody>{rows.map(([label, cash, coins]) => <tr key={label} className="border-t last:bg-emerald-50 last:font-semibold">
        <th className="py-1.5 text-left font-medium">{label}</th>
        <td className="break-all">{rounded(cash)}</td><td className="break-all">{rounded(coins)}</td>
      </tr>)}</tbody>
    </table>
    <p className="text-xs text-slate-600">欠款 NT$ {rounded(d.debt)}　轉帳保留 NT$ {rounded(d.captureReservedAmount)}</p>
    {d.transferBlocked && <p className="text-amber-800">轉帳處理中，暫時無法提領。</p>}
  </section>;
}

function ReportRows({ data }: { data: Page }) {
  if (!data.total) return <p className="py-10 text-center text-slate-500">此期間沒有紀錄</p>;
  const orders = "orders" in data;
  const headings = orders
    ? ["訂單 / 最後入帳", "商品淨額", "服務費", "運費淨額", "額外退款", "實拿現金", "實拿金幣"]
    : ["交易 / 時間", "現金（元）", "金幣（個）", "關聯編號 / 備註"];
  return <div className="min-w-0 overflow-x-auto">
    <table className="w-full text-right tabular-nums">
      <thead className="bg-slate-50 text-xs text-slate-600"><tr>
        {headings.map(h => <th key={h} className="whitespace-nowrap px-3 py-2 first:text-left">{h}</th>)}
      </tr></thead>
      <tbody className="divide-y">{orders ? data.orders.map(row => (
        <tr key={row.orderId}>
          <td className="min-w-48 max-w-60 break-all px-3 py-3 text-left">
            {row.merchantTradeNo || row.orderId}
            <div className="text-xs text-slate-500">{dateTime(row.latest)}</div>
          </td>
          {([row.gross, row.commission, row.shipping, row.extraRefund, row.netCash, row.netCoins]).map((v, i) =>
            <td key={i} className="px-3 last:font-medium">{format(v)}</td>)}
        </tr>
      )) : data.transactions.map(row => {
        const detail = row.detail;
        const values = row.type === "release" ? detail : row;
        return <tr key={row.id}>
          <td className="whitespace-nowrap px-3 py-3 text-left">{labels[row.type] || row.type}
            <div className="text-xs text-slate-500">{dateTime(row.createdAt)}</div></td>
          <td className="px-3">{format(values.cash)}</td><td className="px-3">{format(values.coinValue, true)}</td>
          <td className="min-w-44 max-w-72 break-all px-3 text-xs">
            {detail.refundId || detail.requestId || detail.orderId || detail.shipmentKey || detail.shipmentId || row.id}
            {detail.reason && <p className="text-slate-500">{detail.reason}</p>}
          </td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function validDetailRange({ startAt, endAt }: Dates) {
  if (!startAt || !endAt) return false;
  const day = (iso: string) => Math.floor((Date.parse(iso) + 8 * 3600000) / 86400000);
  return Date.parse(endAt) >= Date.parse(startAt) && day(endAt) - day(startAt) < 90;
}

function DateFilters({ dates, setDates, detail = false }: {
  dates: Dates; setDates: (range: Dates) => void; detail?: boolean;
}) {
  const [draft, setDraft] = useState(() => dates.preset ? emptyDraft : {
    start: dates.startAt?.slice(0, 10) ?? "", end: dates.endAt?.slice(0, 10) ?? "",
  });
  const [error, setError] = useState("");
  function applyCustom() {
    const range: Dates = draft.start || draft.end ? customDates(draft.start, draft.end) : { preset: "全部" };
    if (detail && !validDetailRange(range)) {
      setError("請填寫開始與結束日期，查詢期間含首尾最多 90 天。");
      return;
    }
    setError("");
    setDates(range);
  }
  return <>
      <div role="group" aria-label={detail ? "明細期間" : "查詢期間"} className="flex flex-wrap gap-1 rounded-lg border bg-slate-50 p-1">
        {presets.filter(preset => !detail || preset !== "全部").map(preset => (
          <Button key={preset} variant={dates.preset === preset ? "default" : "ghost"}
            aria-pressed={dates.preset === preset} onClick={() => {
              setDraft(emptyDraft);
              setError("");
              setDates(presetDates(preset));
            }}>{preset}</Button>
        ))}
      </div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); applyCustom(); }}>
        <label className="grid gap-1 text-xs text-slate-600">開始日期
          <input type="date" className="h-8 rounded-lg border px-2 text-sm" aria-label={detail ? "明細開始日期" : "收益開始日期"}
            value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} />
        </label>
        <label className="grid gap-1 text-xs text-slate-600">結束日期
          <input type="date" className="h-8 rounded-lg border px-2 text-sm" aria-label={detail ? "明細結束日期" : "收益結束日期"} min={draft.start}
            value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} />
        </label>
        <Button type="submit" variant="outline">套用自訂期間</Button>
      </form>
      {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
  </>;
}

function ReportDialog({ kind, sellerId, dates: overview, close }: {
  kind: Report; sellerId: string; dates: Dates; close: () => void;
}) {
  const { params, pagination, update } = useSellerView();
  const override = params.get(kind + "Period");
  const dates = useMemo(() => {
    const range = readRange(override) ?? overview;
    return validDetailRange(range) ? range : presetDates("近 30 天");
  }, [override, overview]);
  const pager = pagination(kind, 20);
  const { page, size } = pager;
  const query = useQuery({
    queryKey: ["seller-revenue", sellerId, kind, dates, page, size],
    queryFn: ({ signal }) => {
      const params = queryFor(sellerId, dates);
      params.set("page", String(page));
      params.set("limit", String(size));
      const path = kind === "orders" ? "orders" : "transaction-report";
      return api.request<Page>(endpoint + path + "?" + params, { signal });
    },
    refetchOnWindowFocus: false, gcTime: 0,
  });
  useClampPage(pager, query.data && Math.ceil(query.data.total / size));
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-5xl">
      <DialogTitle className="text-lg font-semibold">{titles[kind]}</DialogTitle>
      <DialogDescription>{period(dates)} · {kind === "orders"
        ? "依期間內入帳合併，含退款沖銷。金額以元計，實拿金幣以個計。"
        : "收益解鎖只改變可用狀態，不重複計入收益。"}</DialogDescription>
      <div className="flex flex-wrap items-end gap-3">
        <DateFilters key={rangeKey(dates)} detail dates={dates}
          setDates={range => update({ [kind + "Period"]: rangeKey(range), [kind + "Page"]: 1 })} />
      </div>
      <p className="text-xs text-slate-500">
        明細可獨立查詢最多 90 天，不會變更總覽。
        {!validDetailRange(overview) && "總覽未指定完整的 90 天內區間，明細預設為近 30 天。"}
      </p>
      {query.isPending ? <Loading /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : <>
        <ReportRows data={query.data} />
        <Pagination total={query.data.total} {...pager} />
      </>}
    </DialogContent>
  </Dialog>;
}

export function SellerRevenue({ sellerId }: { sellerId: string }) {
  const { params, update } = useSellerView();
  const key = params.get("period");
  const [revision, setRevision] = useState(0);
  const dates = useMemo(() => readRange(key) ?? presetDates("近 30 天"), [key, revision]);
  const dialog = (["orders", "transactions"] as const).find(kind => kind === params.get("report"));
  const setDialog = (report?: Report) => update({ report });
  function setDates(range: Dates) {
    update({
      period: rangeKey(range), ordersPeriod: undefined, transactionsPeriod: undefined,
      ordersPage: undefined, transactionsPage: undefined,
    });
  }
  const query = useQuery({
    queryKey: ["seller-revenue", sellerId, "overview", dates],
    queryFn: ({ signal }) => api.request<Summary>(endpoint + "overview?" + queryFor(sellerId, dates), { signal }),
    refetchOnWindowFocus: false, gcTime: 0,
  });
  const d = query.data;
  function refresh() {
    if (dates.preset && dates.preset !== "全部") setRevision(n => n + 1);
    else void query.refetch();
  }
  return <div className="space-y-5 p-4 text-sm sm:p-5">
    <div className="flex flex-wrap items-end gap-3">
      <DateFilters key={rangeKey(dates)} dates={dates} setDates={setDates} />
      <Button className="ml-auto" variant="outline" disabled={query.isFetching} onClick={refresh}>
        <RefreshCw className={query.isFetching ? "animate-spin" : ""} />重新整理
      </Button>
    </div>
    {query.isPending ? <Loading /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : d && <>
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">商品收益 · {period(dates)}</h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDialog("orders")}><ReceiptText />{titles.orders}</Button>
            <Button variant="outline" onClick={() => setDialog("transactions")}><ListOrdered />{titles.transactions}</Button>
          </div>
        </div>
        {d.coverageStart ? <Metrics fields={[
          ["商品淨額（元）", d.gross], ["服務費（元）", d.commission], ["運費淨額（元）", d.shipping],
          ["實拿現金（元）", d.netCash], ["實拿金幣（個）", d.netCoins],
        ]} /> : <p className="text-amber-800">尚未設定收益起算時間。</p>}
        <p className="text-xs leading-5 text-slate-500">商品淨額已扣商品退款，含金幣折算（10 個金幣折合 1 元）。實拿收益含運費、額外退款及收益調整，不含提領。</p>
        {!!d.accountingWarnings.length && <p role="alert" className="text-amber-800">有 {d.accountingWarnings.length} 筆運費資料待核對。</p>}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Balances data={d} />
        <section className="space-y-3">
          <h3 className="font-semibold">廣告錢包</h3>
          <Metrics fields={[["目前餘額（元）", d.walletBalance], ["其中鎖定（元）", d.lockedBalance]]} />
          <Metrics fields={[["期間廣告費（元）", d.advertisementSpend], ["折算金幣（個）", d.convertedCoins]]} />
          <p className="text-xs text-slate-500">廣告資金與商品收益分開計算。</p>
        </section>
      </div>
      <p className="border-t pt-3 text-xs leading-5 text-slate-500">
        台灣時間 · 更新於 {dateTime(d.asOf)}　收益起算 {dateTime(d.coverageStart)}　日期篩選不影響目前餘額。總覽數值四捨五入至整數。
      </p>
    </>}
    {dialog && <ReportDialog key={dialog} kind={dialog} sellerId={sellerId} dates={dates} close={() => setDialog(undefined)} />}
  </div>;
}
