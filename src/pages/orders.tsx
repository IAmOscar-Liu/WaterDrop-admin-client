import { thresholdLabel, type ShippingInfo } from "@/lib/shipping-threshold";
import { HomeDispatch, type Dispatch } from "@/components/home-dispatch";
import { Pagination, RefreshButton } from "@/components/list-controls";
import { StatusTabs, type Counts } from "@/components/status-count";
import { Badge } from "@/components/ui/badge";
import { RotateCcw, ShoppingBag, Store, Truck, Monitor } from "lucide-react";
import { missingImage } from "@/components/media-fallback";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ProductDetails, type Product } from "./category-products";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  CalendarClock,
  CircleCheck,
  CreditCard,
  Landmark,
  UserRound,
  Mail,
  Fingerprint,
  ReceiptText,
  Copy,
  Check,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/api";
import { dateTime, rounded } from "@/lib/format";
import { ErrorPanel, Loading } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const states = {
  paid: "已付款",
  pending: "待付款",
  "payment-processing": "付款處理中",
  failed: "付款失敗",
  expired: "已逾期",
  canceled: "已取消",
};
const shipping: Record<string, string> = {
  pending: "待出貨",
  shipped: "已出貨",
  ready_for_pickup: "待取貨",
  delivered: "已送達",
  returned: "已退回",
  cancelled: "已取消",
  exception: "物流異常",
  unknown: "狀態不明",
};
const refunds: Record<string, string> = {
  pending: "待審核",
  processing: "處理中",
  completed: "已完成",
  rejected: "已駁回",
  cancelled: "已取消",
};
type Order = {
  id: string;
  merchantTradeNo: string | null;
  createdAt: string;
  completedAt: string | null;
  orderStatus: keyof typeof states;
  orderPayment: "Credit" | "ATM";
  user?: { id: string; name?: string; email?: string };
  shippingInfo?: ShippingInfo | null;
  items: {
    id: string;
    productVariantId?: string;
    deliveryId?: string | null;
    productNameAtSale: string;
    seller?: { id: string; name: string } | null;
    productId: string;
    product?: { images?: string[] };
    quantity: number;
    unitPriceAtSale: number;
    variantAtSale?: { name?: string };
    variantImage?: string;
    refundItems?: { id: string; status: string }[];
  }[];
  deliveries: {
    id: string;
    merchantTradeNo: string;
    status: string;
    LogisticsType?: string;
    metadata?: { temperature?: string; dispatch?: Dispatch } | null;
    fee?: number;
    feeDeduction?: number;
    freight?: { id: string; paid: string | null; state: "review" | "reserved" | "refunded" | "open"; refundId: string | null }[];
    LogisticsSubType?: string;
    RtnMsg?: string;
  }[];
  subTotal: number;
  shippingCost: number;
  shippingCostDeduction: number;
  discountCoin: number;
  transactionFee: number;
  totalAmount: number;
};
type List = {
  counts?: Counts;
  orders: Order[];
  total: number;
  totalPages: number;
};
const money = (value: number) =>
  "NT$ " + rounded(value ?? 0);
const payment = (order: Order) =>
  order.orderPayment === "ATM" ? "ATM 轉帳" : "信用卡";
const field = "h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm";
const endpoint = "/api/admin/order/";

function Status({ status }: { status: Order["orderStatus"] }) {
  const color =
    status === "paid"
      ? "bg-emerald-50 text-emerald-800"
      : status === "pending" || status === "payment-processing"
        ? "bg-amber-50 text-amber-800"
        : "bg-slate-100 text-slate-600";
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${color}`}>
      {states[status]}
    </span>
  );
}

function ProductView({ id, close }: { id: string; close: () => void }) {
  const query = useQuery({
    queryKey: ["order-product", id],
    queryFn: ({ signal }) =>
      api.request<Product>("/api/admin/product/" + encodeURIComponent(id), {
        signal,
      }),
  });
  if (query.data) return <ProductDetails product={query.data} close={close} />;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogTitle>商品詳情</DialogTitle>
        <DialogDescription>商品 ID　{id}</DialogDescription>
        {query.isError ? (
          <ErrorPanel
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <Loading label="正在載入商品" />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ItemPhoto({ item }: { item: Order["items"][number] }) {
  const [index, setIndex] = useState(0);
  // An unchanged src does not fire another error when the variant repeats a product URL.
  const sources = [item.variantImage, ...(item.product?.images ?? [])]
    .map((url) => url?.trim())
    .filter(Boolean);
  const src = [...new Set(sources)][index];
  return (
    <img
      key={src || missingImage}
      src={src || missingImage}
      alt=""
      referrerPolicy="no-referrer"
      className="size-12 shrink-0 rounded-lg border border-slate-200 bg-white object-cover"
      onError={src ? () => setIndex(index + 1) : undefined}
    />
  );
}

function CopyValue({ label, value }: { label: string; value: string }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(""), 2000);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  const copied = feedback === "已複製";
  return (
    <span className="inline-flex max-w-full items-center gap-1 align-middle">
      <span className="min-w-0 select-all break-all">{value}</span>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="text-slate-500 hover:text-blue-700"
        title={"複製" + label}
        aria-label={"複製" + label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setFeedback("已複製");
          } catch {
            setFeedback("複製失敗，請手動複製");
          }
        }}
      >
        {copied ? <Check className="text-emerald-600" /> : <Copy />}
      </Button>
      <span
        role="status"
        className={copied ? "sr-only" : "text-xs text-red-700"}
      >
        {feedback}
      </span>
    </span>
  );
}

function Info({
  icon: Icon,
  label,
  value,
  copy = false,
}: {
  icon: LucideIcon;
  label: string;
  value?: string | null;
  copy?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <dt className="flex w-24 shrink-0 items-center gap-2 text-slate-500">
        <Icon aria-hidden className="size-4" />
        {label}
      </dt>
      <dd className="min-w-0 break-all text-slate-900 tabular-nums">
        {copy && value ? (
          <CopyValue label={label} value={value} />
        ) : (
          value || "—"
        )}
      </dd>
    </div>
  );
}

const stores: Record<string, string> = {
  UNIMART: "7-11",
  FAMI: "全家",
  HILIFE: "萊爾富",
};

function OrderItems({ items }: { items: Order["items"] }) {
  const [params] = useSearchParams();
  return (
    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50">
      {items.map((item) => (
        <div
          key={item.id}
          className="flex items-center gap-3 px-3 py-3 sm:px-4"
        >
          <ItemPhoto item={item} />
          <div className="min-w-0 flex-1">
            {item.seller && (
              <div
                className="mb-1 flex items-center gap-1 text-xs text-slate-600"
                title={item.seller.id}
              >
                <Store className="size-3.5 shrink-0" />
                <span className="truncate">{item.seller.name}</span>
              </div>
            )}
            <Link
              className="font-semibold break-words text-blue-700 underline-offset-4 hover:underline focus-visible:underline"
              to={
                "?" +
                new URLSearchParams({
                  ...Object.fromEntries(params),
                  productId: item.productId,
                })
              }
            >
              {item.productNameAtSale}
            </Link>
            {(item.variantAtSale?.name || !!item.refundItems?.length) && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                {item.variantAtSale?.name && (
                  <span className="break-all">{item.variantAtSale.name}</span>
                )}
                {item.refundItems?.map((r) => (
                  <Badge
                    key={r.id}
                    variant="outline"
                    className={
                      r.status === "completed"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : r.status === "rejected"
                          ? "border-rose-200 bg-rose-50 text-rose-800"
                          : r.status === "cancelled"
                            ? "border-slate-200 bg-slate-100 text-slate-600"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                    }
                  >
                    {r.status === "completed" ? (
                      <CircleCheck aria-hidden />
                    ) : (
                      <RotateCcw aria-hidden />
                    )}
                    退款 · {refunds[r.status] ?? r.status}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          <div className="shrink-0 text-right tabular-nums">
            <p className="font-semibold text-slate-900">
              {money(item.unitPriceAtSale)}
            </p>
            <p className="mt-1 text-xs text-slate-500">數量：{item.quantity}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function deliveryMessage(status: string, virtual: boolean) {
  switch (status) {
    case "pending": return "訂單處理中(賣家已收到訂單資料)";
    case "shipped": return virtual ? "賣家已出貨" : "賣家已出貨，配送中";
    case "delivered": return virtual ? "虛擬商品已交付" : "商品已送達";
    case "returned": return "商品已退回";
    case "cancelled": return "運單已取消";
    case "exception": return "配送異常，請聯絡賣家";
    default: return shipping[status] ?? "等待更新配送狀態";
  }
}

function Shipment({
  delivery: d,
  shippingInfo,
  items,
}: {
  delivery: Order["deliveries"][number];
  shippingInfo: Order["shippingInfo"];
  items: Order["items"];
}) {
  const sellers = new Map<string, string>();
  const lines = items.filter((item) => item.deliveryId === d.id);
  const discount = thresholdLabel(shippingInfo, d, lines);
  const quantity = lines.reduce((sum, item) => sum + item.quantity, 0);
  for (const item of lines) {
    if (item.seller) sellers.set(item.seller.id, item.seller.name);
  }
  const brand =
    stores[d.LogisticsSubType?.trim().toUpperCase().replace(/C2C$/, "") ?? ""];
  const virtual = d.LogisticsType === "virtual";
  const home = d.LogisticsType === "home_delivery";
  const cvs = !virtual && !home && (!!brand || d.LogisticsType === "CVS");
  const message = virtual || home ? d.RtnMsg?.trim() || deliveryMessage(d.status, virtual) : cvs ? d.RtnMsg : null;
  const Icon = cvs ? Store : virtual ? Monitor : Truck;
  const label = cvs && brand
    ? brand + " 超商取貨"
    : cvs
      ? "超商取貨"
      : virtual
        ? "虛擬商品"
        : d.LogisticsType === "home_delivery"
          ? d.metadata?.temperature === "refrigerated" ? "冷藏宅配" : d.metadata?.temperature === "ambient" ? "常溫宅配" : "宅配（溫層待確認）"
          : d.LogisticsSubType || "其他配送";
  const tone: Record<string, string> = {
    pending: "bg-amber-50 text-amber-800",
    shipped: "bg-blue-50 text-blue-800",
    ready_for_pickup: "bg-indigo-50 text-indigo-800",
    delivered: "bg-emerald-50 text-emerald-800",
    returned: "bg-orange-50 text-orange-800",
    exception: "bg-rose-50 text-rose-800",
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <span className="flex items-center gap-2 font-semibold">
          <Icon aria-hidden className="size-4 text-slate-500" />
          {label}
        </span>
        <Badge className={tone[d.status] ?? "bg-slate-200 text-slate-700"}>
          {shipping[d.status] ?? d.status}
        </Badge>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-3">
          <span className="shrink-0 text-slate-500">店家</span>
          <span className="min-w-0 break-words font-medium">
            {Array.from(sellers.values()).join("、") || "—"}
          </span>
        </div>
        <Dialog>
          <DialogTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0 bg-white text-blue-700"
              disabled={!lines.length}
            >
              <ShoppingBag aria-hidden />
              {lines.length ? `查看商品（${quantity} 件）` : "無關聯商品"}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[85vh] overflow-y-auto text-sm sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>運單商品</DialogTitle>
              <DialogDescription className="break-words">
                {label} · {d.merchantTradeNo || d.id} · 共 {quantity} 件
              </DialogDescription>
            </DialogHeader>
            {message && (
              <p className="break-words rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
                {message}
              </p>
            )}
            <OrderItems items={lines} />
          </DialogContent>
        </Dialog>
      </div>
      {discount && (
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
          <span className="text-slate-500">{discount}</span>
          <span className="font-medium tabular-nums text-emerald-700">− {money(d.feeDeduction!)}</span>
        </div>
      )}
      {!virtual && !d.freight?.length && <p className="mt-2 text-sm text-amber-800">缺少原運費紀錄，請查核</p>}
      {!virtual && d.freight?.map(f => (
        <div key={f.id} className="mt-2 flex items-baseline gap-3">
          <span className="shrink-0 text-slate-500">原運費實收</span>
          <div className="min-w-0 font-medium tabular-nums">
            {f.paid == null ? "待查核" : money(Number(f.paid))}
            {f.state === "reserved" && " · 已保留退款"}
            {f.state === "refunded" && " · 已退還"}
            {f.refundId && <div className="break-all text-xs text-slate-500">退款編號 {f.refundId}</div>}
          </div>
        </div>
      ))}
      {home && <HomeDispatch saved={d.metadata?.dispatch} />}
      <div className="mt-2 flex items-center gap-3">
        <span className="shrink-0 text-slate-500">
          {d.merchantTradeNo ? (d.LogisticsType === "home_delivery" ? "平台運單編號" : "物流單號") : "運單 ID"}
        </span>
        <CopyValue
          label={d.merchantTradeNo ? (d.LogisticsType === "home_delivery" ? "平台運單編號" : "物流單號") : "運單 ID"}
          value={d.merchantTradeNo || d.id}
        />
      </div>
    </div>
  );
}

function Details({ id, close }: { id: string; close: () => void }) {
  const query = useQuery({
    queryKey: ["orders", "detail", id],
    queryFn: ({ signal }) =>
      api.request<Order>(endpoint + encodeURIComponent(id), { signal }),
  });
  const o = query.data;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto text-sm sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>訂單詳情</DialogTitle>
          <DialogDescription className="flex items-center gap-2 text-xs">
            <span className="shrink-0">訂單 ID</span>
            <CopyValue label="訂單 ID" value={id} />
          </DialogDescription>
        </DialogHeader>
        {query.isError ? (
          <ErrorPanel
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : !o ? (
          <Loading label="正在載入訂單" />
        ) : (
          <>
            <section className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50 px-4">
              <div className="flex items-center justify-between gap-2 py-3">
                <div className="flex min-w-0 items-center gap-2 font-semibold text-slate-900">
                  <ReceiptText
                    className="size-5 shrink-0 text-blue-700"
                    aria-hidden
                  />
                  <span className="shrink-0 text-sm">訂單編號</span>
                  {o.merchantTradeNo ? (
                    <CopyValue label="訂單編號" value={o.merchantTradeNo} />
                  ) : (
                    "尚無交易編號"
                  )}
                </div>
                <span className="shrink-0">
                  <Status status={o.orderStatus} />
                </span>
              </div>
              <dl className="grid gap-3 py-3 sm:grid-cols-2">
                <Info
                  icon={CalendarClock}
                  label="下單時間"
                  value={dateTime(o.createdAt)}
                />
                <Info
                  icon={CircleCheck}
                  label="付款時間"
                  value={dateTime(o.completedAt)}
                />
                <Info
                  icon={o.orderPayment === "ATM" ? Landmark : CreditCard}
                  label="付款方式"
                  value={payment(o)}
                />
              </dl>
              <dl className="grid gap-1 py-3">
                <Info icon={UserRound} label="買家" value={o.user?.name} />
                <Info icon={Mail} label="電子信箱" value={o.user?.email} copy />
                <Info
                  icon={Fingerprint}
                  label="買家 ID"
                  value={o.user?.id}
                  copy
                />
              </dl>
            </section>
            <section>
              <h3 className="mb-2 flex items-center gap-2 font-semibold">
                <ShoppingBag aria-hidden className="size-4 text-blue-700" />
                訂購商品
              </h3>
              <OrderItems items={o.items} />
            </section>
            <div className="space-y-1 rounded-xl bg-slate-50 p-4 tabular-nums">
              <p className="flex justify-between">
                商品總額<span>{money(o.subTotal)}</span>
              </p>
              <p className="flex justify-between">
                金幣折抵（{rounded(o.discountCoin ?? 0)} 金幣）
                <span>− {money((o.discountCoin ?? 0) / 10)}</span>
              </p>
              <p className="flex justify-between">
                運費<span>{money(o.shippingCost)}</span>
              </p>
              {!!o.shippingCostDeduction && (
                <p className="flex justify-between">
                  運費減免<span>− {money(o.shippingCostDeduction)}</span>
                </p>
              )}
              {!!o.transactionFee && (
                <p className="flex justify-between">
                  交易手續費<span>{money(o.transactionFee)}</span>
                </p>
              )}
              <p className="flex justify-between border-t pt-2 font-semibold">
                應付金額<span>{money(o.totalAmount)}</span>
              </p>
            </div>
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 font-semibold">
                <Truck aria-hidden className="size-4 text-blue-700" />
                運單資訊
              </h3>
              {!o.deliveries.length && (
                <p className="text-slate-500">尚無運單</p>
              )}
              {o.deliveries.map((d) => (
                <Shipment key={d.id} delivery={d} shippingInfo={o.shippingInfo} items={o.items} />
              ))}
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const valid = status === "all" || Object.hasOwn(states, status);
  const applied = valid ? status : "paid";
  const [size, setSize] = useState(20);
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const selected = params.get("orderId");
  const product = params.get("productId");
  const filter = new URLSearchParams();
  for (const key of ["merchantTradeNo", "seller", "startDate", "endDate"]) {
    const value = params.get(key);
    if (value) filter.set(key, value);
  }
  const formKey = filter.toString();
  if (applied !== "all") filter.set("status", applied);
  const filters = "&" + filter.toString();
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: !value });
  }
  const setPage = (n: number) => change("page", String(n));
  const select = (id: string) => change("orderId", id);
  const query = useQuery({
    queryKey: ["orders", "list", filters, page, size],
    queryFn: ({ signal }) =>
      api.request<List>(
        endpoint + "list?page=" + page + "&limit=" + size + "&order=desc" + filters,
        { signal },
      ),
  });
  if (!valid)
    return (
      <Navigate
        replace
        to={
          "?" +
          new URLSearchParams({ ...Object.fromEntries(params), status: "paid" })
        }
      />
    );
  const result = query.data;
  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">訂單管理</h1>
        <RefreshButton queries={[query]} />
      </header>
      <form
        key={formKey}
        className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const params = new URLSearchParams();
          const term = String(form.get("term")).trim();
          const seller = String(form.get("seller") ?? "").trim();
          if (seller) params.set("seller", seller);
          if (term) params.set("merchantTradeNo", term);
          params.set("status", applied);
          if (form.get("start"))
            params.set("startDate", form.get("start") + "T00:00:00+08:00");
          if (form.get("end"))
            params.set("endDate", form.get("end") + "T23:59:59.999+08:00");
          setParams(params);
        }}
        onReset={() => setParams({ status: "paid" })}
      >
        <label className="grid flex-1 gap-1">
          訂單或物流單號
          <input
            className={field}
            name="term"
            defaultValue={params.get("merchantTradeNo") ?? ""}
            placeholder="輸入至少 4 碼開頭"
            pattern="[^%_\s]{4,}"
            title="請輸入至少 4 碼單號開頭"
          />
        </label>
        <label className="grid min-w-40 flex-1 gap-1">
          店家
          <input
            className={field}
            name="seller"
            maxLength={120}
            defaultValue={params.get("seller") ?? ""}
            placeholder="店家名稱或 ID"
          />
        </label>
        <label className="grid gap-1">
          下單起日
          <input
            name="start"
            type="date"
            className={field}
            defaultValue={params.get("startDate")?.slice(0, 10)}
            onChange={(e) => {
              const end = e.currentTarget.form?.elements.namedItem(
                "end",
              ) as HTMLInputElement;
              end.min = e.target.value;
            }}
          />
        </label>
        <label className="grid gap-1">
          下單迄日
          <input
            name="end"
            min={params.get("startDate")?.slice(0, 10)}
            defaultValue={params.get("endDate")?.slice(0, 10)}
            type="date"
            className={field}
          />
        </label>
        <Button className="h-9">
          <Search />
          查詢
        </Button>
        <Button type="reset" variant="outline" className="h-9">
          清除
        </Button>
      </form>
      <StatusTabs
        label="訂單狀態"
        active={applied}
        counts={result?.counts}
        tabs={{ ...states, all: "全部狀態" }}
        onChange={(value) => {
          const next = new URLSearchParams(params);
          next.set("status", value);
          next.delete("page");
          setParams(next);
        }}
      />
      {query.isError ? (
        <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
      ) : !result ? (
        <Loading label="正在查詢訂單" />
      ) : (
        <section className="overflow-hidden rounded-xl border bg-white text-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  {[
                    "訂單編號／下單時間",
                    "買家",
                    "店家",
                    "商品",
                    "付款方式",
                    "應付金額",
                    "狀態",
                    "操作",
                  ].map((h) => (
                    <th key={h} className="p-4">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="p-4">
                      {o.merchantTradeNo || o.id}
                      <p className="text-xs text-slate-500">
                        {dateTime(o.createdAt)}
                      </p>
                    </td>
                    <td className="p-4">
                      {o.user?.name || "—"}
                      <p className="text-xs text-slate-500">{o.user?.email}</p>
                    </td>
                    <td className="p-4">
                      <div className="grid justify-items-start gap-1">
                        {Array.from(
                          new Map(
                            o.items.map(({ seller }) => [seller?.id, seller]),
                          ).values(),
                        ).map((store) =>
                          store ? (
                            <button
                              type="button"
                              key={store.id}
                              title={store.name + " · " + store.id}
                              aria-label={"篩選店家 " + store.name}
                              className="flex max-w-44 items-center gap-1 text-blue-700 hover:underline"
                              onClick={() => {
                                const next = new URLSearchParams(params);
                                next.set("seller", store.id);
                                next.delete("page");
                                setParams(next);
                              }}
                            >
                              <Store className="size-4 shrink-0" />
                              <span className="truncate">{store.name}</span>
                            </button>
                          ) : (
                            <span key="unknown">—</span>
                          ),
                        )}
                        {!o.items.length && "—"}
                      </div>
                    </td>
                    <td
                      className="max-w-56 truncate p-4"
                      title={o.items.map((i) => i.productNameAtSale).join("、")}
                    >
                      {o.items[0]?.productNameAtSale || "—"}
                      {o.items.length > 1 && " 等 " + o.items.length + " 項"}
                    </td>
                    <td className="p-4">{payment(o)}</td>
                    <td className="p-4 tabular-nums">{money(o.totalAmount)}</td>
                    <td className="p-4">
                      <Status status={o.orderStatus} />
                    </td>
                    <td className="p-4">
                      <Button variant="outline" onClick={() => select(o.id)}>
                        查看詳情
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!result.orders.length && (
            <p className="p-10 text-center text-slate-500">
              查無符合條件的訂單
            </p>
          )}
          <Pagination total={result.total} page={page} size={size} onPage={setPage} onSize={setSize} />
        </section>
      )}
      {selected && product && (
        <ProductView
          key={product}
          id={product}
          close={() => change("productId", "")}
        />
      )}
      {selected && !product && (
        <Details id={selected} close={() => select("")} />
      )}
    </div>
  );
}
