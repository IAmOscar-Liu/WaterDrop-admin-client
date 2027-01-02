import { StatusTabs, type Counts } from "@/components/status-count";
import { Link, useParams } from "react-router-dom";
import { ActionAcknowledgment, DeleteAction, SellerRecords } from "@/components/seller-records";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Building2, CalendarDays, ChevronDown, CircleCheck, Clock, ContactRound, Hash,
  IdCard, Mail, MapPin, MessageSquare, Phone, Search, Settings, Store, Truck, UserRound,
} from "lucide-react";
import { Popover } from "radix-ui";
import { ErrorPanel, Feedback, Loading } from "@/components/feedback";
import { Pagination, RefreshButton } from "@/components/list-controls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { dateTime, rounded } from "@/lib/format";
import { useClampPage, useSellerView } from "@/lib/seller-view";
import { sellerKey } from "@/lib/support";
import type { Account } from "@/lib/types";

type Status = Account["status"];
type Seller = Account & {
  avatar_url?: string | null;
  deletedAt?: string | null;
  realName: string | null;
  phone: string | null;
  address: string | null;
  isEmailVerified: boolean;
  isProfileComplete: boolean;
  missingProfileFields?: string[];
  createdAt: string;
  lastLoginAt: string | null;
  companyInfo: {
    companyName: string | null;
    taxId: string | null;
    contactName: string | null;
    contactPhone: string | null;
  } | null;
};
type Page = { accounts: Seller[]; counts: Counts; total: number; totalPages: number };
const labels = { active: "啟用", inactive: "停用", banned: "封鎖" };
const statuses = Object.keys(labels) as Status[];
const statusTabs = { ...labels, all: "全部" };
const colors = {
  active: "bg-emerald-50 text-emerald-800",
  inactive: "bg-slate-100 text-slate-700",
  banned: "bg-red-50 text-red-800",
};

function contactBlock(seller: Seller) {
  if (seller.status !== "active") return "帳號已" + labels[seller.status];
  if (!seller.isEmailVerified) return "信箱未驗證";
  if (!seller.isProfileComplete) return "資料未完成";
}

const profileFields: Record<string, string> = {
  name: "店名", realName: "姓名", phone: "手機",
};

function OnboardingProgress({ seller }: { seller: Seller }) {
  const { isEmailVerified: email, isProfileComplete: profile } = seller;
  const done = Number(email) + Number(profile);
  const label = !email ? "待驗證信箱" : !profile ? "待補基本資料" : "開通完成";
  const Icon = !email ? Mail : !profile ? ContactRound : CircleCheck;
  const missing = seller.missingProfileFields?.map(field => profileFields[field]).filter(Boolean);
  return (
    <div className="w-36 space-y-1.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className={"inline-flex items-center gap-1.5 font-medium " +
          (done === 2 ? "text-emerald-700" : "text-amber-800")}>
          <Icon className="size-3.5" aria-hidden />{label}
        </span>
        <span aria-hidden className="tabular-nums text-slate-500">{done}/2</span>
      </div>
      <div role="progressbar" aria-label="開通進度" aria-valuemin={0} aria-valuemax={2}
        aria-valuenow={done} aria-valuetext={`已完成 ${done} 項，共 2 項，${label}`}
        className="flex gap-1">
        {[email, profile].map((complete, index) => (
          <span key={index} className={"h-1 flex-1 rounded-full " +
            (complete ? "bg-emerald-500" : "bg-slate-200")} />
        ))}
      </div>
      {!profile && !!missing?.length && (
        <p className="text-slate-600">待補正　{missing.join("、")}</p>
      )}
    </div>
  );
}

function Avatar({ seller }: { seller: Seller }) {
  const [failed, setFailed] = useState("");
  return seller.avatar_url && seller.avatar_url !== failed ? (
    <img className="size-12 shrink-0 rounded-full border bg-white object-cover"
      src={seller.avatar_url} alt={seller.name || "賣家頭像"} loading="lazy"
      onError={() => setFailed(seller.avatar_url!)} />
  ) : (
    <span className="grid size-12 shrink-0 place-items-center rounded-full bg-sky-50 text-sky-700"><Store className="size-5" /></span>
  );
}

export function SellerProfilePage() {
  const { sellerId } = useParams();
  const { listLink } = useSellerView();
  const account = useQuery({
    queryKey: ["sellers", "profile", sellerId],
    queryFn: ({ signal }) => api.request<Seller>("/api/admin/account/" + encodeURIComponent(sellerId!), { signal }),
    staleTime: 0, gcTime: 0,
  });
  return (
    <div className="space-y-4">
      <Link to={listLink("/sellers")} className="flex w-fit items-center gap-1.5 text-sm font-medium text-sky-800 hover:underline"><ArrowLeft className="size-4" aria-hidden />返回賣家管理</Link>
      {account.isPending ? <Loading /> : account.error ? (
        <ErrorPanel error={account.error} onRetry={() => account.refetch()} />
      ) : account.data.role !== "seller" || account.data.id !== sellerId ? (
        <Feedback error message="找不到賣家帳號。" />
      ) : <SellerProfile key={sellerId} seller={account.data} />}
    </div>
  );
}

const channels = [
  ["UNIMARTC2CFreeShippingThreshold", "7-ELEVEN"],
  ["FAMIC2CFreeShippingThreshold", "全家"],
  ["HILIFEC2CFreeShippingThreshold", "萊爾富"],
  ["homeDeliveryFreeShippingThreshold", "常溫宅配"],
  ["homeDeliveryRefrigFreeShippingThreshold", "冷藏宅配"],
] as const;

type ChannelThresholds = Partial<Record<typeof channels[number][0], number | null>>;

function SellerThresholds({ sellerId }: { sellerId: string }) {
  const rates = useQuery({
    queryKey: ["shipping-fee", sellerId],
    queryFn: ({ signal }) => api.request<Record<string, ChannelThresholds>>(
      "/api/delivery/shipping-fee", { method: "POST", body: JSON.stringify({ accountIds: [sellerId] }), signal },
    ),
  });
  const thresholds = rates.data?.[sellerId];
  const configured = channels.some(([key]) => thresholds?.[key] != null);
  return (
    <section className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t bg-slate-50/80 px-4 py-3 text-sm sm:px-5" aria-label="目前免運門檻">
      <h3 className="flex items-center gap-2 font-semibold"><Truck className="size-4 text-slate-500" aria-hidden />目前免運門檻</h3>
      {rates.isError ? <button className="text-blue-700" onClick={() => rates.refetch()}>載入失敗，重新載入</button>
        : !rates.data ? <span role="status">載入中…</span>
        : !configured ? <span className="text-slate-500">所有通路皆未設定</span> : (
          <dl className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:w-auto xl:flex-1">
            {channels.map(([key, label]) => {
              const amount = thresholds?.[key];
              return <div key={key} className="border-l pl-3">
                <dt className="text-xs text-slate-600">{label}</dt>
                <dd className={amount == null ? "text-slate-500" : "font-medium tabular-nums text-emerald-800"}>
                  {amount == null ? "未設定" : amount === 0 ? "一律免運" : "滿 NT$ " + rounded(amount) + " 免運"}
                </dd>
              </div>;
            })}
          </dl>
        )}
    </section>
  );
}

function SellerProfile({ seller }: { seller: Seller }) {
  const client = useQueryClient();
  const [next, setNext] = useState<Status>();
  const [acknowledged, setAcknowledged] = useState(false);
  const [notice, setNotice] = useState("");
  const refresh = async () => {
    await Promise.all([["sellers"], sellerKey, ["support-recipients"]].map(
      (queryKey) => client.invalidateQueries({ queryKey }),
    ));
  };
  const update = useMutation({
    mutationFn: (status: Status) => api.request("/api/admin/account/update", {
      method: "PUT", body: JSON.stringify({ id: seller.id, status }),
    }),
    onSuccess: async (_, status) => {
      await refresh();
      setNotice((seller.name || seller.email) + " 的帳號已" + labels[status] + "。");
      setNext(undefined);
    },
  });
  const [expanded, setExpanded] = useState(false);
  const company = seller.companyInfo;
  const fields = [
    ["賣家 ID", seller.id, IdCard],
    ["地址", seller.address, MapPin],
    ["信箱驗證", seller.isEmailVerified ? "已驗證" : "未驗證", Mail],
    ["基本資料", seller.isProfileComplete ? "已完成" : "未完成", ContactRound],
    ["註冊時間", dateTime(seller.createdAt), CalendarDays],
    ["最後登入", dateTime(seller.lastLoginAt), Clock],
  ] as const;
  const companyFields = [
    ["公司名稱", company?.companyName, Store],
    ["統一編號", company?.taxId, Hash],
    ["公司聯絡人", company?.contactName, UserRound],
    ["公司電話", company?.contactPhone, Phone],
  ] as const;
  return (
    <>
      {notice && <Feedback message={notice} onDismiss={() => setNotice("")} />}
      <section className="overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
          <Avatar seller={seller} />
          <div className="min-w-0 flex-1 break-all">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{seller.name || "未設定店名"}</h2>
              <span className={"shrink-0 rounded-full px-3 py-1 text-sm " + colors[seller.status]}>
                {seller.deletedAt ? "已刪除" : labels[seller.status]}
              </span>
            </div>
            <p className="text-sm text-slate-600">{seller.email}</p>
          </div>
          <div className="order-last flex min-w-0 flex-1 basis-[calc(100%_-_110px)] flex-wrap gap-x-3 gap-y-1 text-sm lg:order-none lg:mr-4 lg:flex-none lg:max-w-[40%] lg:gap-x-5">
            <span className="flex min-w-0 items-center gap-2 break-all"><ContactRound aria-hidden className="size-4 shrink-0 text-slate-500" /><span className="sr-only">聯絡人</span>{seller.realName || "—"}</span>
            <span className="flex min-w-0 items-center gap-2 break-all tabular-nums"><Phone aria-hidden className="size-4 shrink-0 text-slate-500" /><span className="sr-only">電話</span>{seller.phone || "—"}</span>
          </div>
          <Button variant="ghost" className="order-last max-sm:px-1 lg:order-none" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            詳細資料<ChevronDown aria-hidden className={expanded ? "rotate-180" : ""} />
          </Button>
          {!seller.deletedAt && (
            <Popover.Root>
              <Popover.Trigger asChild>
                <Button variant="outline" className="max-sm:size-8 max-sm:px-0"><Settings aria-hidden /><span className="max-sm:sr-only">設定</span></Button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content align="end" sideOffset={6} collisionPadding={12} aria-label="賣家帳號設定"
                  className="z-50 grid w-48 gap-2 rounded-xl border bg-white p-3 shadow-xl">
                  {statuses.filter(s => s !== seller.status).map(s => (
                    <Popover.Close key={s} asChild>
                      <Button variant="outline" onClick={() => { update.reset(); setAcknowledged(false); setNext(s); }}>
                        {labels[s]}帳號
                      </Button>
                    </Popover.Close>
                  ))}
                  <DeleteAction kind="account" id={seller.id} name={(seller.name || "未設定店名") + " · " + seller.email}
                    onDeleted={async () => {
                      await refresh();
                      setNotice("帳號已軟刪除，App 已隱藏商品與廣告。");
                    }} />
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          )}
        </div>
        {expanded && (
          <div className="grid gap-5 border-t p-4 text-sm sm:p-5 xl:grid-cols-[3fr_2fr]">
            {[
              { title: "帳號資料", icon: UserRound, rows: fields },
              { title: "公司資料", icon: Building2, rows: companyFields },
            ].map(({ title, icon: SectionIcon, rows }) => (
              <section key={title} className="min-w-0">
                <h3 className="mb-3 flex items-center gap-2 font-semibold">
                  <SectionIcon aria-hidden className="size-4 text-sky-700" />{title}
                </h3>
                <dl className="grid grid-cols-2 gap-3">
                  {rows.map(([key, value, Icon]) => (
                    <div key={key} className={key === "賣家 ID" || key === "地址" ? "col-span-2" : ""}>
                      <dt className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Icon aria-hidden className="size-3.5 shrink-0" />{key}
                      </dt>
                      <dd className="mt-1 break-all">{value || "—"}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        )}
        <SellerThresholds sellerId={seller.id} />
      </section>
      {next && (
        <Dialog open onOpenChange={open => { if (!open && !update.isPending) setNext(undefined); }}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" showCloseButton={!update.isPending}>
            <DialogTitle className="pr-7 text-lg font-semibold">確認{labels[next]}賣家帳號？</DialogTitle>
            <DialogDescription className="break-all rounded-lg bg-slate-50 p-3 text-slate-700">
              <strong className="block">{seller.name || "未設定店名"} · {seller.email}</strong>
              <span className="text-xs">賣家 ID　{seller.id}</span>
            </DialogDescription>
            <p className="font-medium">帳號狀態　{labels[seller.status]} → {labels[next]}</p>
            {next === "active" ? (
              <ul className="list-disc space-y-2 pl-5 leading-6 text-slate-700">
                <li>解除帳號限制。賣家及所屬員工仍須符合各自的登入與開通條件。</li>
                <li>賣家完成信箱驗證及基本資料後，原有的賣家客服對話會重新顯示。</li>
                <li>App 會重新顯示符合條件的商品與廣告。已下架、暫停或刪除的項目不會自動啟用。</li>
              </ul>
            ) : (
              <>
                <p className="rounded-lg bg-amber-50 p-3 leading-6 text-amber-900">
                  {next === "inactive" ? "停用適合暫時停止後台存取。" : "封鎖可用來標記違規帳號。"}
                  停用與封鎖的權限限制相同，管理員可隨時重新啟用。
                </p>
                <ul className="list-disc space-y-2 pl-5 leading-6 text-slate-700">
                  <li>賣家與所屬員工{seller.status === "active" ? "將" : "仍"}無法登入或使用後台，水鏡會隱藏該店的客服對話。</li>
                  <li>App 會隱藏這家店的商品與廣告，停止新訂單、付款重試及廣告派發。原設定會保留，重新啟用帳號後只恢復符合條件的項目。</li>
                  <li>訂單、運單與退款紀錄會保留。請確認未完成的案件有人跟進。</li>
                </ul>
              </>
            )}
            {next !== "active" && (
              <ActionAcknowledgment action={labels[next] + "賣家帳號"} checked={acknowledged}
                disabled={update.isPending} onChange={setAcknowledged} />
            )}
            {update.error && <Feedback error message={errorMessage(update.error)} />}
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={update.isPending} onClick={() => setNext(undefined)}>取消</Button>
              <Button variant={next === "active" ? "default" : "destructive"}
                disabled={update.isPending || (next !== "active" && !acknowledged)} onClick={() => update.mutate(next)}>
                {update.isPending ? "儲存中…" : "確認" + labels[next]}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      <SellerRecords sellerId={seller.id} hidden={!!seller.deletedAt || seller.status !== "active"} />
    </>
  );
}

export function SellersPage() {
  const { params, update, pagination, listLink } = useSellerView();
  const pager = pagination("", 20);
  const { page, size } = pager;
  const search = params.get("search") ?? "";
  const [input, setInput] = useState(search);
  useEffect(() => setInput(search), [search]);
  const status = Object.keys(statusTabs).find(value => value === params.get("status")) ?? "active";
  const list = useQuery({
    queryKey: ["sellers", page, size, search, status],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ role: "seller", page: String(page), limit: String(size) });
      if (search) params.set("search", search);
      if (status !== "all") params.set("status", status);
      return api.request<Page>("/api/admin/account/list?" + params, { signal });
    },
    gcTime: 0,
  });
  useClampPage(pager, list.data?.totalPages);
  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">賣家管理</h1>
        <RefreshButton queries={[list]} />
      </header>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <form className="flex flex-wrap items-center gap-3 border-b p-4" onSubmit={(event) => {
          event.preventDefault();
          update({ search: input.trim(), page: 1 });
        }}>
          <div className="w-full max-sm:[&>div]:grid max-sm:[&>div]:grid-cols-2 sm:w-auto">
            <StatusTabs label="篩選帳號狀態" tabs={statusTabs} active={status}
              counts={list.data?.counts} onChange={key => update({ status: key, page: 1 })} />
          </div>
          <div className="relative min-w-0 flex-1 sm:min-w-44 sm:max-w-sm">
            <Search className="absolute left-3 top-2 size-4 text-slate-400" />
            <Input type="search" aria-label="店名或信箱" placeholder="搜尋店名或信箱"
              className="pl-9" value={input} onChange={(event) => {
                setInput(event.target.value);
                if (!event.target.value && search) { update({ search: "", page: 1 }); }
              }} />
          </div>
          <Button type="submit">搜尋</Button>
        </form>
        {list.isPending ? <Loading /> : list.error ? (
          <ErrorPanel error={list.error} onRetry={() => list.refetch()} />
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,2fr)_7rem_4rem_9rem_9rem_13rem] items-center gap-3 bg-slate-50 px-5 py-3 text-xs font-medium text-slate-500 xl:grid">
              <span>商店名稱與聯絡信箱</span><span>真實姓名與電話</span><span>帳號狀態</span><span>開通進度</span><span>最後登入</span><span className="text-right">操作</span>
            </div>
            {!list.data.accounts.length && (
              <p className="py-16 text-center text-sm text-slate-500">沒有符合條件的賣家</p>
            )}
            {list.data.accounts.map((seller) => {
              const blocked = contactBlock(seller);
              return (
                <article key={seller.id} className="grid gap-3 border-t border-slate-100 px-5 py-4 text-sm xl:grid-cols-[minmax(0,2fr)_7rem_4rem_9rem_9rem_13rem] xl:items-center">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar seller={seller} />
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold">{seller.name || "未設定店名"}</h2>
                      <p className="break-all text-xs text-slate-500">{seller.email}</p>
                    </div>
                  </div>
                  <div className="break-all">
                    <p>{seller.realName || "—"}</p>
                    <p className="text-xs tabular-nums text-slate-600">{seller.phone || "—"}</p>
                  </div>
                  <span className={"w-fit rounded-full px-2.5 py-1 text-xs font-medium " + colors[seller.status]}>{labels[seller.status]}</span>
                  <OnboardingProgress seller={seller} />
                  <span className="text-xs text-slate-600"><span className="xl:hidden">最後登入　</span>{dateTime(seller.lastLoginAt)}</span>
                  <div className="flex flex-wrap gap-2 xl:justify-end">
                    <Button variant="outline" asChild><Link to={listLink("/sellers/" + seller.id)}>查看詳情</Link></Button>
                    {blocked ? (
                      <Button disabled title={blocked}><MessageSquare />聯絡賣家</Button>
                    ) : (
                      <Button asChild>
                        <Link to={"/seller-support?sellerId=" + encodeURIComponent(seller.id)}><MessageSquare />聯絡賣家</Link>
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
            <Pagination {...pager} total={list.data.total} unit="位賣家" />
          </>
        )}
      </section>
    </div>
  );
}
