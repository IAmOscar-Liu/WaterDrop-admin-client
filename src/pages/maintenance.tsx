import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarClock, RefreshCw, Radio, Wrench } from "lucide-react";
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
import { ErrorPanel, Feedback, Loading } from "@/components/feedback";

const endpoint = "/api/admin/maintenance";
const states = {
  normal: "正常運作",
  scheduled: "已排程",
  draining: "已暫停新訂單",
  active: "維護中",
};
const audiences = {
  all: "全部 App 用戶",
  selected: "指定用戶",
  none: "未設定通知對象",
};
const actions = {
  schedule: [
    "排定維護",
    "開始前 30 分鐘停止新訂單。若距離開始不足 30 分鐘，將立即停止接單。",
  ],
  start: [
    "立即維護",
    "所有 App 用戶將立即進入維護畫面，沒有 30 分鐘的結帳緩衝，也不會發送通知。",
  ],
  extend: ["延長維護", "只更新預計結束時間，不會再次發送通知。"],
  cancel: ["取消排程", "恢復正常接單。已發出的通知不會撤回。"],
  recover: ["開始復原", "維持維護畫面，同時處理綠界回傳資料並核對交易狀態。"],
  end: ["重新開放", "結束維護，讓所有用戶重新使用 App 並下單。"],
};
type Action = keyof typeof actions;
type Status = {
  revision: string;
  environment: string;
  state: keyof typeof states;
  audience: keyof typeof audiences;
  recovering: boolean;
  reconciled: boolean;
  pending: number;
  serverTime: string;
  startsAt: string | null;
  drainStartsAt: string | null;
  estimatedEndAt: string | null;
  notification?:
    | "incomplete"
    | {
        recipients: number;
        accepted: number;
        devices: number;
        failed: number;
        noDevices: number;
      };
};
const minute = 60000;
const taipei = (ms: number) =>
  new Date(ms + 480 * minute).toISOString().slice(0, 16);
const display = (date: string | null) =>
  date ? taipei(Date.parse(date)).replace("T", " ") : "—";
// datetime-local omits zero seconds. The dev API requires RFC 3339 seconds.
const iso = (date: string) =>
  (date.length === 16 ? date + ":00" : date) + "+08:00";

export function MaintenancePage() {
  const query = useQuery({
    queryKey: ["maintenance"],
    queryFn: ({ signal }) => api.request<Status>(endpoint, { signal }),
    refetchInterval: 5000,
    retry: false,
    staleTime: 0,
  });
  const [dialog, setDialog] = useState<{ action: Action; snapshot: Status }>();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [notify, setNotify] = useState(false);
  const [feedback, setFeedback] = useState<{
    message: string;
    error?: boolean;
  }>();
  const change = useMutation({
    mutationFn: (body: object) =>
      api.request<Status>(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: ({ notification: n }) => {
      if (n === "incomplete")
        setFeedback({
          message: "排程已儲存，通知發送中斷。請確認送達情況。",
          error: true,
        });
      else if (n)
        setFeedback({
          message: `已排程。通知對象 ${n.recipients} 人，推播平台接受 ${n.accepted} / ${n.devices} 台，無裝置 ${n.noDevices} 人，失敗 ${n.failed} 人。`,
          error: n.failed > 0 || n.accepted < n.devices,
        });
      else setFeedback({ message: "維護設定已更新。" });
    },
    onError: (e) =>
      setFeedback({
        error: true,
        message:
          e instanceof ApiError && e.status === 409
            ? "維護狀態已變更，請重新確認。"
            : e instanceof ApiError && e.status === 400
              ? "請確認開始與結束時間。"
              : "無法確認操作結果，請重新整理並確認狀態。",
      }),
    onSettled: () => query.refetch(),
  });
  const data = query.data;
  if (query.error instanceof ApiError && query.error.status === 403)
    return (
      <Feedback error message="此環境未啟用維護管理，或帳號沒有操作權限。" />
    );
  if (query.error)
    return <ErrorPanel error={query.error} onRetry={() => query.refetch()} />;
  if (!data) return <Loading />;
  const active = data.state === "active";
  const ready = data.reconciled && data.pending === 0;
  const action = dialog?.action;
  const timed =
    action === "schedule" || action === "start" || action === "extend";
  const now = Date.parse(data.serverTime);
  function open(action: Action, snapshot: Status) {
    const base =
      action === "extend"
        ? Math.max(now, Date.parse(snapshot.estimatedEndAt!))
        : now;
    setStart(taipei(now + 60 * minute));
    setEnd(taipei(base + (action === "schedule" ? 90 : 30) * minute));
    setNotify(false);
    setFeedback(undefined);
    setDialog({ action, snapshot });
  }
  function button(key: Action, disabled = false) {
    return (
      <Button
        variant={
          key === "cancel" || key === "start"
            ? "destructive"
            : key === "extend"
              ? "outline"
              : "default"
        }
        disabled={disabled || change.isPending}
        onClick={() => open(key, data!)}
      >
        {actions[key][0]}
      </Button>
    );
  }
  const invalid =
    timed &&
    (!end ||
      Date.parse(iso(end)) <= now ||
      (action === "schedule" &&
        (!start || Date.parse(iso(start)) <= now || start >= end)) ||
      (action === "extend" &&
        Date.parse(iso(end)) <= Date.parse(data.estimatedEndAt!)));
  const stale = dialog && dialog.snapshot.revision !== data.revision;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <section className="rounded-2xl bg-[#1f2a44] p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-sm text-slate-300">
              <Radio className="size-4" />
              App 服務狀態 · {data.environment}
            </p>
            <h2 className="mt-2 flex items-center gap-3 text-2xl font-semibold">
              <span
                className={`size-3 rounded-full ${data.state === "normal" ? "bg-emerald-400" : "bg-amber-300"}`}
              />
              {data.recovering ? "復原中" : states[data.state]}
            </h2>
          </div>
          <button
            className="flex items-center gap-2 text-sm text-slate-200 hover:text-white"
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            <RefreshCw className={query.isFetching ? "size-4 animate-spin" : "size-4"} />
            重新整理 · 更新於 {display(data.serverTime).slice(-5)}
          </button>
        </div>
        <dl className="mt-6 grid gap-4 border-t border-white/15 pt-5 sm:grid-cols-3">
          {[
            ["停止接單", data.drainStartsAt],
            ["開始維護", data.startsAt],
            ["預計結束", data.estimatedEndAt],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-slate-300">{label}</dt>
              <dd className="mt-1 font-medium tabular-nums">
                {display(value)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {feedback && (
        <Feedback {...feedback} onDismiss={() => setFeedback(undefined)} />
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <CalendarClock className="size-5" />
          維護時段
        </h2>
        <p className="my-4 text-sm leading-6 text-slate-600">
          時間均為台灣時間（UTC+8）。開始前 30
          分鐘停止新訂單。預計結束時間僅供參考，復原完成後需手動重新開放。
        </p>
        <div className="flex flex-wrap gap-3">
          {data.state === "normal" ? (
            <>
              {button("schedule")}
              {button("start")}
            </>
          ) : (
            <>
              {button("extend")}
              {!active && button("cancel")}
            </>
          )}
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Wrench className="size-5" />
          復原與開放
        </h2>
        <div className="my-4 flex flex-wrap gap-4 text-sm text-slate-600">
          <span>
            綠界待處理 <strong>{data.pending} 筆</strong>
          </span>
          <span>
            交易核對　
            {data.reconciled
              ? "已完成"
              : data.recovering
                ? "進行中"
                : "尚未開始"}
          </span>
        </div>
        {active &&
          (data.recovering ? button("end", !ready) : button("recover"))}
        <p className="mt-3 text-sm leading-6 text-slate-500">
          主伺服器與資料庫需在線才能操作。交易核對完成且待處理筆數歸零後，才能重新開放。
        </p>
      </section>
      {change.isPending && <Loading label="正在更新維護設定，請稍候" />}
      <Dialog
        open={!!dialog}
        onOpenChange={(value) => {
          if (!value) setDialog(undefined);
        }}
      >
        {dialog && action && (
          <DialogContent>
            <form
              className="space-y-5"
              onSubmit={(event) => {
                event.preventDefault();
                if (stale || invalid || change.isPending) return;
                change.mutate({
                  action,
                  revision: dialog.snapshot.revision,
                  ...(timed ? { estimatedEndAt: iso(end) } : {}),
                  ...(action === "schedule"
                    ? { startsAt: iso(start), notify }
                    : {}),
                });
                setDialog(undefined);
              }}
            >
              <DialogHeader>
                <DialogTitle>
                  {actions[action][0]} · {dialog.snapshot.environment}
                </DialogTitle>
                <DialogDescription>{actions[action][1]}</DialogDescription>
              </DialogHeader>
              {action === "schedule" && (
                <label className="block text-sm">
                  開始時間（台灣）
                  <input
                    required
                    className="mt-2 block w-full rounded-lg border p-2"
                    type="datetime-local"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
              )}
              {timed && (
                <label className="block text-sm">
                  預計結束時間（台灣）
                  <input
                    required
                    className="mt-2 block w-full rounded-lg border p-2"
                    type="datetime-local"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
              )}
              {action === "schedule" && (
                <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                  <input
                    type="checkbox"
                    className="mt-1"
                    disabled={dialog.snapshot.audience === "none"}
                    checked={notify}
                    onChange={(e) => setNotify(e.target.checked)}
                  />
                  同時發送推播與訊息中心通知（
                  {audiences[dialog.snapshot.audience]}）
                </label>
              )}
              {stale ? (
                <Feedback error message="狀態已變更，請關閉後重新操作。" />
              ) : (
                invalid && (
                  <Feedback
                    error
                    message="請選擇未來的時間，結束時間須晚於開始時間或原訂結束時間。"
                  />
                )
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialog(undefined)}
                >
                  返回
                </Button>
                <Button
                  type="submit"
                  disabled={!!stale || invalid || change.isPending}
                >
                  {notify ? "確認排程並發送通知" : "確認" + actions[action][0]}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
