import { thresholdLabel, type ShippingInfo } from "@/lib/shipping-threshold";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { dateTime, rounded } from "@/lib/format";
import { ErrorPanel, Loading } from "./feedback";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

type Log = { id: string; status: string; createdAt: string; message?: string; RtnMsg?: string; RtnCode?: string };
type Order = { shippingInfo?: ShippingInfo | null; id: string; merchantTradeNo?: string; user?: { name?: string; email?: string } };
type Line = {
  productVariantId?: string;
  id: string; productNameAtSale: string; quantity: number; unitPriceAtSale?: number;
  variantAtSale?: { name?: string; sku?: string }; product?: { sellerId: string };
  refundWindowSource?: "payment_for_testing" | "receipt" | null; refundDeadlineAt?: string | null; refundWindowHoursAtSale?: number | null;
};
type RecordInfo = { id: string; status: string; createdAt: string; updatedAt?: string; logs?: Log[] };
export type Delivery = RecordInfo & {
  merchantTradeNo?: string; LogisticsType: string; LogisticsSubType?: string;
  RtnMsg?: string; AllPayLogisticsID?: string; CVSPaymentNo?: string;
  order?: Order; receivedAt?: string; fee?: number; feeDeduction?: number;
  cvsStoreInfo?: { storeName?: string; storeAddress?: string };
  homeDeliveryData?: { name?: string; phone?: string; address?: string };
  metadata?: { temperature?: string; dispatch?: { method: string; carrier?: string; trackingNumber?: string; note?: string } };
  items: Line[];
};
export type Refund = RecordInfo & {
  reason: string; quantity: number; note?: string; refundAmount?: number; extraRefundAmount?: number;
  paidRefundAmount?: number | null; rejectionReason?: string; cashRefundAmount?: number; coins?: number; returnableCoins?: number;
  shippingReimbursement?: { shippingAmount?: string; buyerPaidAmount?: string | null };
  metadata?: {
    returnMethod?: string;
    ezshipFreight?: { fee: number; payer: "seller" | "buyer" };
    horizonRefundWorkflow?: { returnCode?: string; returnLogisticsStatus?: string; inspectionConfirmedAt?: string };
    homeReturn?: { status: string; temperature?: string; proof?: string; arrangement?: {
      recipient?: string; phone?: string; address?: string;
      method?: string; carrier?: string; tracking?: string; instructions?: string; pickup?: string; shipBy?: string;
    } };
  };
  orderItem: Line & { order: Order; delivery?: { merchantTradeNo?: string } };
};

export const statuses = {
  product: { active: "上架", inactive: "下架" },
  delivery: { pending: "待出貨", shipped: "已出貨", delivered: "已送達", ready_for_pickup: "待取貨",
    returned: "已退回", cancelled: "已取消", exception: "異常", unknown: "待確認" },
  refund: { pending: "待審核", processing: "處理中", completed: "已完成", rejected: "已拒絕", cancelled: "已取消" },
};
export type Kind = keyof typeof statuses;
export type Selection = { kind: "delivery" | "refund"; id: string };
const parcelStates: Record<string, string> = { code_sent: "已提供寄件代碼", returned: "已退回", arranged: "已安排", in_transit: "寄回中", received: "已收件", cancelled: "已取消" };
const methods: Record<string, string> = { buyer_sends: "買家寄回", seller_pickup: "賣家取件", ezship: "EZShip",
  home_delivery: "自辦宅配", ecpay: "綠界", waived: "免寄回" };
const brands: Record<string, string> = { UNIMARTC2C: "7-ELEVEN", FAMIC2C: "全家", HILIFEC2C: "萊爾富" };

export const money = (value?: number | string | null) => value == null ? "—" : "NT$ " + rounded(value);
export function deliveryName(d: Delivery) {
  if (d.LogisticsType === "home_delivery") return d.metadata?.temperature === "refrigerated" ? "冷藏宅配"
    : d.metadata?.temperature === "ambient" ? "常溫宅配" : "宅配";
  if (d.LogisticsType === "virtual") return "虛擬商品";
  return brands[d.LogisticsSubType ?? ""] || d.LogisticsSubType || d.LogisticsType;
}

export function RecordStatus({ kind, value }: { kind: Kind; value: string }) {
  const labels: Record<string, string> = statuses[kind];
  const color = ["delivered", "completed", "active"].includes(value) ? "bg-emerald-50 text-emerald-800"
    : ["exception", "rejected", "returned"].includes(value) ? "bg-rose-50 text-rose-800"
    : ["processing", "shipped"].includes(value) ? "bg-sky-50 text-sky-800"
    : ["pending", "ready_for_pickup"].includes(value) ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600";
  return <span className={"inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium " + color}>
    <span className="size-1.5 rounded-full bg-current" />{labels[value] ?? value}
  </span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0">
    <div className="mb-1 text-xs text-slate-500">{label}</div>
    <div className="break-words font-medium tabular-nums">{children ?? "—"}</div>
  </div>;
}

function Fields({ title, rows }: { title: string; rows: [string, string | undefined][] }) {
  return <section className="space-y-3">
    <h3 className="font-semibold">{title}</h3>
    <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
      {rows.map(([label, content]) => content && <Field key={label} label={label}>{content}</Field>)}
    </div>
  </section>;
}

function ShipmentInfo({ d, sellerId }: { d: Delivery; sellerId: string }) {
  const dispatch = d.metadata?.dispatch;
  const home = d.homeDeliveryData;
  const store = d.cvsStoreInfo;
  const discount = thresholdLabel(d.order?.shippingInfo, d, d.items.filter(i => i.product?.sellerId === sellerId));
  return <>
    <Fields title="配送資訊" rows={[
      ["訂單編號", d.order?.merchantTradeNo || d.order?.id], ["平台運單編號", d.merchantTradeNo],
      ["配送方式", deliveryName(d)], ["建立時間", dateTime(d.createdAt)],
      ["物流商", dispatch?.method === "self" ? "賣家親送" : dispatch?.carrier],
      ["物流單號", dispatch?.trackingNumber || d.AllPayLogisticsID], ["寄件編號", d.CVSPaymentNo],
      ["收件人", home?.name], ["聯絡電話", home?.phone], ["收件地址", home?.address],
      ["取貨門市", store?.storeName], ["門市地址", store?.storeAddress],
      [discount ?? "運費減免", discount ? "− " + money(d.feeDeduction) : undefined],
      ["實收運費", d.fee == null ? undefined : money(d.fee - (d.feeDeduction ?? 0))],
      ["確認送達時間", d.receivedAt && dateTime(d.receivedAt)], ["親送備註", dispatch?.note],
      ["物流回報", d.RtnMsg],
    ]} />
    <section>
      <h3 className="mb-2 font-semibold">運單商品</h3>
      {d.items.filter(i => i.product?.sellerId === sellerId).map(item => (
        <div key={item.id} className="flex flex-wrap justify-between gap-2 border-t py-3">
          <div className="min-w-0 break-words">
            <strong>{item.productNameAtSale}</strong>
            <p className="text-slate-500">{item.variantAtSale?.name}　{item.variantAtSale?.sku}</p>
            {item.refundDeadlineAt && <p className="text-xs text-slate-500">{item.refundWindowSource === "payment_for_testing" ? "測試退貨期限（付款起算）" : "退貨期限"}　{dateTime(item.refundDeadlineAt)}</p>}
          </div>
          <span>{money(item.unitPriceAtSale)} × {item.quantity}</span>
        </div>
      ))}
    </section>
  </>;
}

function RefundInfo({ r }: { r: Refund }) {
  const item = r.orderItem;
  const parcel = r.metadata?.homeReturn;
  const a = parcel?.arrangement;
  const method = a?.method || r.metadata?.returnMethod;
  const workflow = r.metadata?.horizonRefundWorkflow;
  const freight = r.metadata?.ezshipFreight;
  const state = parcel?.status || workflow?.returnLogisticsStatus;
  return <>
    <Fields title="申請內容" rows={[
      ["訂單編號", item.order.merchantTradeNo || item.order.id], ["原運單編號", item.delivery?.merchantTradeNo],
      ["商品", item.productNameAtSale], ["規格", item.variantAtSale?.name], ["申請數量", String(r.quantity)],
      ["申請時間", dateTime(r.createdAt)], ["申請原因", r.reason], ["買家備註", r.note],
      ["拒絕原因", r.rejectionReason], ["最後更新", r.updatedAt && dateTime(r.updatedAt)],
    ]} />
    <Fields title="退款明細" rows={[
      ["商品退款（抵扣後）", money(r.paidRefundAmount)], ["額外調整（含運費）", money(r.extraRefundAmount)],
      ["其中退還運費", money(r.shippingReimbursement?.shippingAmount)], ["現金退款", money(r.cashRefundAmount)],
      ["抵扣金幣", rounded(r.coins)], ["退還金幣", rounded(r.returnableCoins)],
    ]} />
    {(method || parcel || state || workflow?.returnCode || freight) && <Fields title="寄回資訊" rows={[
      ["寄回方式", method && (methods[method] || method)], ["包裹狀態", state && (parcelStates[state] || state)],
      ["寄件代碼", workflow?.returnCode], ["驗收時間", workflow?.inspectionConfirmedAt && dateTime(workflow.inspectionConfirmedAt)],
      ["整件寄回運費", freight && money(freight.fee)], ["寄回運費負擔", freight && (freight.payer === "buyer" ? "買家" : "賣家")],
      ["退貨收件人", a?.recipient], ["收件電話", a?.phone], ["寄回地址", a?.address],
      ["物流商", a?.carrier], ["寄回單號", a?.tracking], ["寄回期限", a?.shipBy && dateTime(a.shipBy)],
      ["取件安排", a?.pickup], ["退貨指引", a?.instructions], ["交寄憑證", parcel?.proof],
    ]} />}
  </>;
}

function recordHistory(data: Delivery | Refund): Log[] {
  const logs = data.logs ?? [];
  if (!("items" in data) || !["virtual", "home_delivery"].includes(data.LogisticsType)) return logs;

  // Manual shipments are created without a carrier callback. Logs are newest first.
  if (!data.createdAt || logs.some(log => log.status === "pending")) return logs;
  return [...logs, {
    id: "created-" + data.id, status: "pending", createdAt: data.createdAt,
    message: "訂單處理中(賣家已收到訂單資料)",
  }];
}

export function RecordDetail({ selection: { kind, id }, sellerId, close }: {
  selection: Selection; sellerId: string; close: () => void;
}) {
  const detail = useQuery({
    queryKey: ["seller-records", sellerId, kind, "detail", id],
    queryFn: ({ signal }) => api.request<Delivery | Refund>("/api/admin/" + kind + "/" + encodeURIComponent(id), { signal }),
    gcTime: 0, staleTime: 0,
  });
  const data = detail.data;
  const history = data ? recordHistory(data) : [];
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogTitle className="flex items-center gap-3 pr-6 text-lg font-semibold">
        {kind === "delivery" ? "運單詳情" : "退貨與退款詳情"}
        {data && <RecordStatus kind={kind} value={data.status} />}
      </DialogTitle>
      <DialogDescription className="break-all">{kind === "delivery" ? "運單 ID" : "退款編號"}　{id}</DialogDescription>
      {detail.isPending ? <Loading /> : detail.error ? <ErrorPanel error={detail.error} onRetry={() => detail.refetch()} /> : data && <>
        {"items" in data ? <ShipmentInfo d={data} sellerId={sellerId} /> : <RefundInfo r={data} />}
        <section>
          <h3 className="mb-3 font-semibold">處理紀錄</h3>
          {!history.length && <p className="text-sm text-slate-500">尚無處理紀錄</p>}
          {history.map(log => <div key={log.id} className="ml-1 border-l pb-4 pl-4">
            <div className="flex flex-wrap items-center gap-2">
              <RecordStatus kind={kind} value={log.status} />
              <time className="text-xs text-slate-500">{dateTime(log.createdAt)}</time>
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words text-slate-600">{log.message || log.RtnMsg || log.RtnCode}</p>
          </div>)}
        </section>
      </>}
    </DialogContent>
  </Dialog>;
}
