import { LayoutDashboard, Wrench } from "lucide-react";

export function DashboardPage() {
  return (
    <section aria-labelledby="dashboard-title" className="space-y-5">
      <h1
        id="dashboard-title"
        className="flex items-center gap-2 text-2xl font-bold"
      >
        <LayoutDashboard className="size-6 text-blue-700" aria-hidden="true" />
        儀表板
      </h1>
      <div className="grid min-h-[clamp(20rem,55vh,36rem)] place-items-center rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
        <div>
          <div
            aria-hidden="true"
            className="relative mx-auto mb-7 grid size-24 place-items-center rounded-full bg-blue-50 ring-8 ring-blue-50/50"
          >
            <LayoutDashboard className="size-12 text-blue-600" strokeWidth={1.6} />
            <span className="absolute bottom-0 right-0 rounded-full bg-[#1f2a44] p-2 text-white ring-4 ring-white">
              <Wrench className="size-4" />
            </span>
          </div>
          <h2 className="text-xl font-semibold text-slate-900">
            我們正在打造新的儀表板
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            目前可從側邊選單查看訂單、處理異常及審核款項。
          </p>
        </div>
      </div>
    </section>
  );
}
