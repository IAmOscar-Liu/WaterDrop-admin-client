import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Box, ChevronRight, EyeOff, Film, Package, RotateCcw, Trash2, Truck, Wallet } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useClampPage, useSellerView } from "@/lib/seller-view";
import { SellerRevenue } from "./seller-revenue";
import { categoryKey } from "@/lib/categories";
import { dateTime } from "@/lib/format";
import { ProductDetails, type Product } from "@/pages/category-products";
import { ErrorPanel, Feedback, Loading } from "./feedback";
import { Pagination, RefreshButton } from "./list-controls";
import {
  deliveryName, Field, money, RecordDetail, RecordStatus, statuses,
  type Delivery, type Kind, type Refund, type Selection,
} from "./seller-record-detail";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

export function ActionAcknowledgment({ action, checked, disabled, onChange }: {
  action: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm font-medium leading-6">
      <input type="checkbox" className="mt-1 size-4 shrink-0 accent-red-700" required
        checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
      我已核對操作對象，並了解「{action}」的影響。
    </label>
  );
}

export function DeleteAction({ kind, name, id, onDeleted }: {
  kind: "account" | "product";
  name: string;
  id: string;
  onDeleted: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const account = kind === "account";
  const title = account ? "刪除賣家帳號" : "刪除商品";
  const deletion = useMutation({
    mutationFn: () => api.request("/api/admin/" + kind + "/" + encodeURIComponent(id), { method: "DELETE" }),
    onSuccess: async () => {
      setOpen(false);
      await onDeleted();
    },
  });
  return (
    <>
      <Button variant="destructive" disabled={deletion.isPending}
        onClick={() => { deletion.reset(); setAcknowledged(false); setOpen(true); }}>
        <Trash2 />{title}
      </Button>
      <Dialog open={open} onOpenChange={value => { if (!deletion.isPending) setOpen(value); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" showCloseButton={!deletion.isPending}>
          <DialogTitle className="pr-7 text-lg font-semibold">確認{title}？</DialogTitle>
          <DialogDescription className="break-all rounded-lg bg-slate-50 p-3 text-slate-700">
            <strong className="block">{name}</strong>
            <span className="text-xs">{account ? "賣家" : "商品"} ID　{id}</span>
          </DialogDescription>
          {account ? (
            <>
              <p className="rounded-lg bg-red-50 p-3 font-medium leading-6 text-red-800">
                帳號將從賣家清單移除，目前無法復原。若只需暫停存取，請改用「停用帳號」。
              </p>
              <ul className="list-disc space-y-2 pl-5 leading-6 text-slate-700">
                <li>賣家與所屬員工的現有登入都會失效，之後無法登入後台。員工帳號仍會保留。</li>
                <li>原信箱無法重新註冊。系統會保留帳號資料、訂單、退款、錢包及交易紀錄。</li>
                <li>App 會隱藏商品與廣告，停止新訂單、付款重試及廣告派發。保留商品和廣告設定，既有訂單與退款仍須處理。</li>
              </ul>
            </>
          ) : (
            <>
              <p className="leading-6">商品及所有規格將下架，未封存的廣告會暫停，並從買家的購物車與收藏中移除。</p>
              <p className="text-red-700">軟刪除會保留交易紀錄，目前無法復原。</p>
            </>
          )}
          <ActionAcknowledgment action={title} checked={acknowledged}
            disabled={deletion.isPending} onChange={setAcknowledged} />
          {deletion.error && <Feedback error message={errorMessage(deletion.error)} />}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={deletion.isPending} onClick={() => setOpen(false)}>取消</Button>
            <Button variant="destructive" disabled={!acknowledged || deletion.isPending} onClick={() => deletion.mutate()}>
              {deletion.isPending ? "刪除中…" : account ? "確認刪除賣家帳號" : "確認刪除"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

type CatalogItem = Product & { avatar?: string; advertisement?: { title?: string } | null };
type Page = {
  products?: CatalogItem[];
  deliveries?: Delivery[];
  refunds?: Refund[];
  total: number; totalPages: number;
};
const tabs = {
  product: { label: "商品與廣告", icon: Package },
  delivery: { label: "運單", icon: Truck },
  refund: { label: "退貨與退款", icon: RotateCcw },
};
const row = "grid items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-xs hover:border-slate-300";
const summary = "flex min-w-0 items-center gap-3";
const symbol = "grid size-11 shrink-0 place-items-center rounded-xl";

function Thumbnail({ item }: { item: CatalogItem }) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = [item.avatar, ...(item.images ?? []), ...item.variants.flatMap(v => v.images ?? [])]
    .find(src => src && !failed.includes(src));
  return image ? (
    <img className="size-16 shrink-0 rounded-xl border bg-white object-contain" loading="lazy"
      src={image} alt="" onError={() => setFailed(prev => [...prev, image])} />
  ) : (
    <div className="grid size-16 shrink-0 place-content-center justify-items-center gap-1 rounded-xl bg-slate-100 text-xs text-slate-500">
      <Box className="size-5" />無圖片
    </div>
  );
}

function ProductRow({ item, view, deleted }: {
  item: CatalogItem; view: () => void; deleted: () => Promise<void>;
}) {
  return (
    <article className={row + " md:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_auto_auto]"}>
      <div className={summary}>
        <Thumbnail item={item} />
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-all text-base font-semibold">{item.name}</h3>
            <RecordStatus kind="product" value={item.status} />
          </div>
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Film className="size-3.5 shrink-0" />
            <span className="truncate" title={item.advertisement?.title}>
              {item.advertisement ? item.advertisement.title || "廣告影片" : "無現行廣告"}
            </span>
          </p>
        </div>
      </div>
      <div className="grid grid-cols-[1.5fr_1fr_1fr] gap-4 lg:min-w-56 lg:border-l lg:pl-5">
        <Field label="售價">{money(item.price)}</Field>
        <Field label="可售庫存">{item.availableStock?.toLocaleString("zh-TW")}</Field>
        <Field label="規格">{item.variants.length} 款</Field>
      </div>
      <div className="flex flex-wrap items-center gap-2 md:col-span-2 md:justify-end xl:col-span-1">
        <Button variant="outline" onClick={view}>{item.advertisement ? "查看商品與廣告" : "查看商品"}</Button>
        <DeleteAction kind="product" id={item.id} name={item.name} onDeleted={deleted} />
      </div>
    </article>
  );
}

function ShipmentRow({ d, sellerId, view }: { d: Delivery; sellerId: string; view: () => void }) {
  const dispatch = d.metadata?.dispatch;
  const lines = d.items.filter(i => i.product?.sellerId === sellerId);
  const names = lines.map(i => i.productNameAtSale + " × " + i.quantity).join("、");
  return (
    <article className={row + " lg:grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_9rem_auto]"}>
      <div className={summary}>
        <span className={symbol + " bg-sky-50 text-sky-700"}><Truck className="size-5" /></span>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{deliveryName(d)}</strong><RecordStatus kind="delivery" value={d.status} />
          </div>
          <p className="truncate text-slate-600" title={names}>{names || "無關聯商品"}</p>
          <p className="truncate text-xs text-slate-500">運單 {d.merchantTradeNo || d.id}</p>
        </div>
      </div>
      <Field label={dispatch?.carrier || "物流單號"}>
        {dispatch?.method === "self" ? "賣家親送" : dispatch?.trackingNumber || d.AllPayLogisticsID || "—"}
      </Field>
      <Field label="建立時間">{dateTime(d.createdAt)}</Field>
      <Button variant="outline" onClick={view}>查看運單<ChevronRight /></Button>
    </article>
  );
}

function RefundRow({ r, view }: { r: Refund; view: () => void }) {
  const item = r.orderItem;
  return (
    <article className={row + " lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)_9rem_auto]"}>
      <div className={summary}>
        <span className={symbol + " bg-violet-50 text-violet-700"}><RotateCcw className="size-5" /></span>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="break-all">{item.productNameAtSale} × {r.quantity}</strong>
            <RecordStatus kind="refund" value={r.status} />
          </div>
          <p className="truncate text-slate-600" title={r.reason}>{r.reason}</p>
          <p className="truncate text-xs text-slate-500">訂單 {item.order.merchantTradeNo || item.order.id}</p>
        </div>
      </div>
      <Field label="商品退款（抵扣後）">{money(r.paidRefundAmount)}</Field>
      <Field label="申請時間">{dateTime(r.createdAt)}</Field>
      <Button variant="outline" onClick={view}>查看退款<ChevronRight /></Button>
    </article>
  );
}

export function SellerRecords({ sellerId, hidden }: { sellerId: string; hidden: boolean }) {
  const client = useQueryClient();
  const { params, pagination, update } = useSellerView();
  const tab = (["product", "delivery", "refund", "revenue"] as const).find(t => t === params.get("tab")) ?? "product";
  const status = tab === "revenue" ? "" : Object.keys(statuses[tab]).find(s => s === params.get(tab + "Status")) ?? "";
  const pager = pagination(tab, 10);
  const { page, size } = pager;
  const record = params.get("record");
  const setTab = (value: Kind | "revenue") => update({ tab: value, record: undefined, report: undefined });
  const [notice, setNotice] = useState("");
  const list = useQuery({
    enabled: tab !== "revenue",
    queryKey: ["seller-records", sellerId, tab, status, page, size],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ sellerId, page: String(page), limit: String(size) });
      if (status) params.set("status", status);
      return api.request<Page>("/api/admin/" + tab + "/list?" + params, { signal });
    },
    staleTime: 0, gcTime: 0,
  });
  useClampPage(pager, list.data?.totalPages);
  const selected = list.data?.products?.find(item => item.id === record);
  const detail: Selection | undefined = record && (
    (tab === "delivery" && list.data?.deliveries?.some(d => d.id === record)) ||
    (tab === "refund" && list.data?.refunds?.some(r => r.id === record))
  ) ? { kind: tab, id: record } : undefined;
  const close = () => update({ record: undefined });
  return (
    <section className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        {(Object.keys(tabs) as Kind[]).map(key => {
          const Icon = tabs[key].icon;
          return (
            <Button key={key} variant={tab === key ? "default" : "ghost"} aria-pressed={tab === key}
              onClick={() => { setTab(key); setNotice(""); }}>
              <Icon />{tabs[key].label}
            </Button>
          );
        })}
        <Button variant={tab === "revenue" ? "default" : "ghost"} aria-pressed={tab === "revenue"}
          onClick={() => { setTab("revenue"); setNotice(""); }}>
          <Wallet />資金與收益總覽
        </Button>
        {tab !== "revenue" && <div className="ml-auto flex items-center gap-2">
          <Select key={tab} value={status || "all"}
            onValueChange={value => update({ [tab + "Status"]: value === "all" ? "" : value, [tab + "Page"]: 1 })}>
            <SelectTrigger aria-label={tabs[tab].label + "狀態"}><SelectValue /></SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="all">全部狀態</SelectItem>
              {Object.entries(statuses[tab]).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          <RefreshButton queries={[list]} />
        </div>}
      </div>
      {tab === "product" && hidden && (
        <p className="flex items-center gap-2 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          <EyeOff className="size-4 shrink-0" />App 已隱藏此店的商品與廣告。下方顯示原本的上架設定。
        </p>
      )}
      {notice && <Feedback message={notice} onDismiss={() => setNotice("")} />}
      {tab === "revenue" ? <SellerRevenue sellerId={sellerId} /> : list.isPending ? <Loading /> : list.error ? (
        <ErrorPanel error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <>
          <div className="space-y-3 bg-slate-50/70 p-3 sm:p-4">
            {!list.data.total && <p className="p-10 text-center text-sm text-slate-500">
              {status ? "沒有符合此狀態的紀錄" : "尚無" + tabs[tab].label + "紀錄"}
            </p>}
            {list.data.products?.map(item => (
              <ProductRow key={item.id} item={item} view={() => update({ record: item.id })} deleted={async () => {
                setNotice("已刪除商品「" + item.name + "」。");
                await Promise.all([["seller-records", sellerId, "product"], ["category-products"], categoryKey, ["order-product", item.id]]
                  .map(queryKey => client.invalidateQueries({ queryKey })));
              }} />
            ))}
            {list.data.deliveries?.map(d => <ShipmentRow key={d.id} d={d} sellerId={sellerId}
              view={() => update({ record: d.id })} />)}
            {list.data.refunds?.map(r => <RefundRow key={r.id} r={r} view={() => update({ record: r.id })} />)}
          </div>
          <Pagination total={list.data.total} {...pager} />
        </>
      )}
      {selected && <ProductDetails product={selected} close={close} />}
      {detail && <RecordDetail selection={detail} sellerId={sellerId} close={close} />}
    </section>
  );
}
