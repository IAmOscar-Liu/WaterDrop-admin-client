import { queue, type Direction } from "@/lib/wallet-requests";
import { exceptionQueue } from "@/lib/exception-queue";
import { TransferReviewCount } from "./transfer-review-count";
import { Brand } from "@/components/brand";
import { SupportProvider, UnreadBadge } from "@/components/support/unread";
import { useState } from "react";
import { NavLink, Outlet, useLocation, Navigate } from "react-router-dom";
import {
  ArrowDownLeft, ArrowUpRight, Truck, CreditCard,
  ShoppingBag,
  UsersRound,
  Tags,
  MessagesSquare,
  Store,
  Wrench,
  ReceiptText,
  LayoutDashboard,
  FileCheck2,
  LogOut,
  Menu,
  PanelLeft,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/auth/auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Feedback, Loading } from "./feedback";
import { useQuery } from "@tanstack/react-query";
import { errorMessage } from "@/lib/api";

export const environmentName = (
  { local: "本機環境", dev: "開發環境", stg: "測試環境" } as const
)[__API_ENV__];
export function QueueCount({to}:{to:string}) {
  const endpoint = "/api/admin" + to;
  const { data } = useQuery({
    ...exceptionQueue<{ total: number }>(endpoint, "new"),
    select: result => result.total,
  });
  return data ? <span className="ml-auto rounded-full bg-amber-100 px-2 text-xs text-amber-900">{data}</span> : null;
}
function WalletCount({direction}:{direction:Direction}) {
  const {data}=useQuery({...queue(direction,{status:"pending",limit:"1"}),select:page=>page.total});
  return data ? <span className="ml-auto rounded-full bg-red-600 px-2 text-xs text-white">{data}</span> : null;
}
function Sidebar({ close }: { close?: () => void }) {
  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white">
      <div className="border-b border-slate-100 px-7 pb-6 pt-8">
        <Brand />
      </div>
      <nav aria-label="主要導覽" className="space-y-4 px-4 py-5">
        {[
          { title: "平台管理", links: [
            { to: "/dashboard", label: "儀表板", icon: LayoutDashboard },
            { to: "/consents", label: "用戶同意書管理", icon: FileCheck2 },
            { to: "/categories", label: "商品分類", icon: Tags },
            { to: "/sellers", label: "賣家管理", icon: UsersRound },
            { to: "/orders", label: "訂單管理", icon: ShoppingBag },
          ] },
          { title: "客服管理", links: [
            { to: "/support", label: "水滴客服", icon: MessagesSquare },
            { to: "/seller-support", label: "賣家客服", icon: Store },
          ] },
          { title: "異常管理", links: [
            { to: "/delivery-exceptions", label: "物流異常", icon: Truck },
            { to: "/payment-exceptions", label: "付款異常", icon: CreditCard },
          ] },
          { title: "資金管理", links: [
            ...((__API_ENV__ !== "stg" || import.meta.env.VITE_STG_TRANSFERS === "true") ? [{ to: "/buyer-transfers", label: "轉帳管理", icon: ReceiptText }] : []),
            { to: "/deposits", label: "入金管理", icon: ArrowDownLeft },
            { to: "/withdrawals", label: "出金管理", icon: ArrowUpRight },
          ] },
          { title: "系統管理", links: [
            { to: "/maintenance", label: "系統維護", icon: Wrench },
          ] },
        ].map(({ title, links }) => (
          <section key={title} aria-label={title} className="space-y-1 border-t border-slate-100 pt-4 first:border-0 first:pt-0">
            <h2 className="px-3 pb-1 text-xs font-semibold tracking-widest text-slate-500">{title}</h2>
            {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={close}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? "bg-[#1f2a44] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`
              }
            >
              <Icon className="size-[18px]" />
              {label}{to.endsWith("-exceptions") && <QueueCount to={to} />}
              {to === "/buyer-transfers" && <TransferReviewCount sidebar />}
              {to === "/deposits" && <WalletCount direction="deposit" />}
              {to === "/withdrawals" && <WalletCount direction="withdrawal" />}
              {to === "/seller-support" && <UnreadBadge audience="seller" className="ml-auto" />}
              {to === "/support" && <UnreadBadge className="ml-auto" />}
            </NavLink>
            ))}
          </section>
        ))}
      </nav>
      <div className="mx-6 mb-6 mt-auto flex items-center gap-2 border-t border-slate-100 pt-5 text-xs tracking-wide text-slate-400">
        <ShieldCheck className="size-4" />
        平台管理員專用
      </div>
    </div>
  );
}
export function ProtectedLayout() {
  const { ready, user, logout } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  if (!ready)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loading label="正在確認登入狀態" />
      </div>
    );
  if (!user || user.role !== "admin") return <Navigate to="/login" replace />;
  const title = location.pathname.startsWith("/categories/")
    ? "分類商品"
    : location.pathname === "/categories"
      ? "商品分類"
      : location.pathname === "/seller-support"
        ? "賣家客服"
      : location.pathname === "/support"
        ? "水滴客服"
        : location.pathname === "/buyer-transfers" ? "轉帳管理"
        : location.pathname === "/deposits" ? "入金管理"
        : location.pathname === "/withdrawals" ? "出金管理"
        : location.pathname.startsWith("/sellers/") ? "賣家詳情"
        : location.pathname === "/sellers" ? "賣家管理"
        : location.pathname === "/orders" ? "訂單管理"
        : location.pathname === "/delivery-exceptions" ? "物流異常"
        : location.pathname === "/payment-exceptions"
          ? "付款異常"
          : location.pathname === "/maintenance"
            ? "系統維護"
            : location.pathname.startsWith("/consents")
              ? "用戶同意書管理"
              : "儀表板";
  return (
    <SupportProvider>
      <div className="min-h-screen bg-[#f6f7f9]">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-slate-200 md:block">
          <Sidebar />
        </aside>
        <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
          <DialogContent className="fixed inset-y-0 left-0 right-auto top-0 h-dvh w-[270px] max-w-[85vw] translate-x-0 translate-y-0 rounded-none p-0">
            <DialogTitle className="sr-only">導覽選單</DialogTitle>
            <DialogDescription className="sr-only">
              選擇平台管理頁面
            </DialogDescription>
            <Sidebar close={() => setMobileOpen(false)} />
          </DialogContent>
        </Dialog>
        <div className="md:ml-[248px]">
          <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-5 backdrop-blur md:px-9">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <Button
                variant="ghost"
                size="icon"
                className="relative md:hidden"
                aria-label="開啟選單"
                onClick={() => setMobileOpen(true)}
              >
                <Menu />
                <UnreadBadge audience="all" className="absolute -right-2 -top-2" />
              </Button>
              <PanelLeft className="hidden size-[18px] text-slate-400 md:block" />
              <span className="hidden h-4 w-px bg-slate-200 md:block" />
              <span className="hidden text-sm text-slate-500 sm:inline">
                平台管理
              </span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <span className="truncate text-sm font-medium">{title}</span>
            </div>
            <div className="flex shrink-0 items-center gap-3 md:gap-5">
              <Badge
                variant="outline"
                className="hidden rounded-md bg-slate-50 px-2.5 py-1 text-xs text-slate-500 sm:inline-flex"
              >
                {environmentName}
              </Badge>
              <div className="flex items-center gap-2.5">
                <div className="grid size-9 place-items-center rounded-full bg-blue-50 text-sm font-semibold text-blue-800">
                  {(user.name || user.email).slice(0, 1).toUpperCase()}
                </div>
                <div className="hidden sm:block">
                  <p className="text-sm font-medium leading-5">
                    {user.name || user.email}
                  </p>
                  <p className="text-xs leading-5 text-slate-500">平台管理員</p>
                </div>
              </div>
              <div className="h-7 w-px bg-slate-200" />
              <Button
                variant="ghost"
                className="gap-2 text-slate-500"
                disabled={signingOut}
                onClick={async () => {
                  setSigningOut(true);
                  setError("");
                  try {
                    await logout();
                  } catch (failure) {
                    setError(errorMessage(failure));
                  } finally {
                    setSigningOut(false);
                  }
                }}
              >
                <LogOut className="size-4" />
                <span className="hidden lg:inline">
                  {signingOut ? "登出中" : "登出"}
                </span>
                <span className="sr-only lg:hidden">登出</span>
              </Button>
            </div>
          </header>
          <main className="mx-auto max-w-[1500px] px-5 py-8 md:px-9 md:py-9">
            {error && (
              <div className="mb-5">
                <Feedback
                  error
                  message={error}
                  onDismiss={() => setError("")}
                />
              </div>
            )}
            <Outlet />
          </main>
        </div>
      </div>
    </SupportProvider>
  );
}
