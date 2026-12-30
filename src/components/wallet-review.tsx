import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  Coins,
  Landmark,
  History,
  AlertTriangle,
  Wallet,
  ArrowUpRight,
  CircleCheck,
  CircleX,
  Clock3,
  UserRound,
} from "lucide-react";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import {
  amounts,
  endpoint,
  format,
  statuses,
  validAmounts,
  walletName,
  type Detail,
  type WalletRow,
} from "@/lib/wallet-requests";
import { Button } from "@/components/ui/button";
import { Loading, ErrorPanel } from "@/components/feedback";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Summary = {
  withdrawableCash: string;
  withdrawableCoins: string;
  debt: string;
  transferBlocked: boolean;
  captureReservedAmount: string;
};
type Action = "completed" | "processing" | "rejected";
type Props = {
  row: WalletRow;
  close: () => void;
  done: (message: string) => void;
};
const field =
  "mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm disabled:bg-slate-100";
const decimal = (n: string) => String(Number(n));

const tones = {
  pending: "bg-amber-100 text-amber-900",
  processing: "bg-blue-100 text-blue-800",
  completed: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-800",
  cancelled: "bg-slate-100 text-slate-600",
};

function WalletAmounts({ cash, coins }: { cash: string; coins: string }) {
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <Banknote aria-hidden className="size-4 text-emerald-700" />
        現金 NT$ {format(cash)}
      </span>
      {Number(coins) > 0 && (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="font-normal text-slate-500">＋</span>
          <Coins aria-hidden className="size-4 text-amber-600" />
          {format(coins)} 金幣
        </span>
      )}
    </span>
  );
}

function ReviewHistory({ row }: { row: WalletRow }) {
  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <History className="size-4 text-slate-500" />
        處理歷程
      </h3>
      <ol className="mt-3">
        {row.history.map((event, i) => {
          const Icon =
            event.status === "completed"
              ? CircleCheck
              : event.status === "pending"
                ? Clock3
                : event.status === "processing"
                  ? ArrowUpRight
                  : CircleX;
          return (
            <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
              {i + 1 < row.history.length && (
                <span className="absolute top-6 bottom-0 left-3 border-l border-slate-200" />
              )}
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-full ${tones[event.status]}`}
              >
                <Icon className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1 space-y-1 break-words">
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <span className="font-medium">
                    {event.status === "pending"
                      ? "提交申請"
                      : statuses[event.status]}
                  </span>
                  <time
                    dateTime={event.at}
                    className="text-xs text-slate-500 tabular-nums"
                  >
                    {dateTime(event.at)}
                  </time>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 text-xs text-slate-600">
                  <span
                    className="inline-flex min-w-0 items-center gap-1 break-all"
                    title={event.actorId}
                  >
                    <UserRound className="size-3.5 shrink-0" />
                    {event.actorName || event.actorId || "系統"}
                  </span>
                  {event.cash && event.coins && (
                    <span>{amounts(event.cash, event.coins)}</span>
                  )}
                </div>
                {event.mockBankReceipt && (
                  <div className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
                    <strong>
                      模擬匯款成功 · NT${" "}
                      {format(String(event.mockBankReceipt.amount))}
                    </strong>
                    <div className="mt-1 break-all">
                      交易序號 {event.mockBankReceipt.reference}
                    </div>
                  </div>
                )}
                {event.reason && (
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs whitespace-pre-wrap text-slate-700">
                    {event.reason}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {row.reason && !row.history.some((h) => h.reason === row.reason) && (
        <p className="mt-2 break-words">{row.reason}</p>
      )}
    </section>
  );
}

export function WalletReview({ row, close, done }: Props) {
  const client = useQueryClient();
  const deposit = row.direction === "deposit";
  const detail = useQuery({
    queryKey: [endpoint, "detail", row.id],
    queryFn: ({ signal }) =>
      api.request<Detail>(endpoint + "/" + row.id, {
        signal,
        cache: "no-store",
      }),
    gcTime: 0,
    staleTime: 0,
    refetchInterval: (query) =>
      query.state.data?.request.status === "processing" &&
      query.state.data.mockPayout
        ? 1000
        : 15000,
  });
  const data = detail.data;
  const r = data?.request ?? row;
  const pending = r.status === "pending";
  const processing = r.status === "processing";
  const summary = useQuery({
    queryKey: [endpoint, "summary", r.sellerId],
    queryFn: ({ signal }) =>
      api.request<Summary>(
        "/api/admin/seller-earnings/summary?sellerId=" + r.sellerId,
        { signal },
      ),
    enabled: !deposit && r.wallet === "revenue" && pending,
    staleTime: 0,
    refetchInterval: 15000,
  });
  const [cash, setCash] = useState(decimal(row.cash));
  const [coins, setCoins] = useState(decimal(row.coins));
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<Action>();
  const [checked, setChecked] = useState(false);
  const [bankVersion, setBankVersion] = useState("");
  const mock = data?.mockPayout;
  const bank = data?.bank;
  const stale = r.updatedAt !== row.updatedAt || r.status !== row.status;
  const blocked =
    summary.data &&
    (Number(summary.data.debt) > 0 || summary.data.transferBlocked);
  const canStart =
    deposit ||
    (!!bank?.version &&
      (r.wallet === "advertising" ||
        (!!summary.data && !blocked && !summary.isError)));
  const approve: Action = pending && !deposit ? "processing" : "completed";
  const label = deposit
    ? "確認入帳"
    : processing
      ? "確認付款完成"
      : mock
        ? "開始模擬匯款"
        : "開始付款";
  const actionLabel = confirm === "rejected" ? "拒絕申請" : label;
  const valid = validAmounts(r, cash, coins);
  const change = useMutation({
    retry: false,
    mutationFn: (action: Action) =>
      api.request<WalletRow>(endpoint + "/" + row.id, {
        method: "PATCH",
        body: JSON.stringify({
          action,
          reason: note.trim() || actionLabel,
          ...(action !== "rejected" && pending && { cash, coins }),
          ...(action === "processing" && { bankVersion }),
        }),
      }),
    onSuccess: (updated) =>
      done(
        updated.status === "processing"
          ? mock
            ? "已送出模擬匯款，約 5 秒後自動結案。可至「已完成」查看交易序號。"
            : "已鎖定金額，請至「付款處理中」核對收款資料並人工匯款。"
          : "申請" + statuses[updated.status],
      ),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: [endpoint] });
    },
  });
  function prepare(action: Action) {
    setChecked(false);
    setBankVersion(bank?.version ?? "");
    setConfirm(action);
  }
  const disabled =
    change.isPending || change.isError || stale || detail.isError;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !change.isPending) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto text-sm sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {deposit ? "入金" : "出金"}申請 · {r.sellerName}
          </DialogTitle>
          <DialogDescription className="break-all">
            申請編號　{r.id}
          </DialogDescription>
        </DialogHeader>
        {detail.isError ? (
          <ErrorPanel
            error={detail.error}
            onRetry={() => void detail.refetch()}
          />
        ) : !data ? (
          <Loading label="正在核對申請" />
        ) : (
          <>
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-semibold">
                  <Wallet className="size-5 text-blue-700" />
                  {walletName(r)}
                </h3>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${tones[r.status]}`}
                >
                  {statuses[r.status]}
                </span>
              </div>
              <p className="break-all text-xs text-slate-500">
                賣家 ID　{r.sellerId}
              </p>
              <dl className="grid gap-3 border-t border-slate-200 pt-3 tabular-nums sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">原申請金額</dt>
                  <dd className="mt-1 font-semibold">
                    <WalletAmounts
                      cash={r.requestedCash}
                      coins={r.requestedCoins}
                    />
                  </dd>
                </div>
                {(processing || r.status === "completed") && (
                  <div>
                    <dt className="text-xs text-slate-500">核定金額</dt>
                    <dd className="mt-1 font-semibold text-emerald-800">
                      <WalletAmounts cash={r.cash} coins={r.coins} />
                    </dd>
                  </div>
                )}
                {summary.data && pending && (
                  <>
                    <div>
                      <dt className="text-xs text-slate-500">
                        保留本筆後尚可提領
                      </dt>
                      <dd className="mt-1 font-semibold">
                        <WalletAmounts
                          cash={summary.data.withdrawableCash}
                          coins={summary.data.withdrawableCoins}
                        />
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600 sm:col-span-2">
                      <div className="flex gap-2">
                        <dt>欠款</dt>
                        <dd
                          className={
                            Number(summary.data.debt) > 0
                              ? "font-semibold text-red-700"
                              : ""
                          }
                        >
                          NT$ {format(summary.data.debt)}
                        </dd>
                      </div>
                      <div className="flex gap-2">
                        <dt>待關帳保留</dt>
                        <dd>
                          NT$ {format(summary.data.captureReservedAmount)}
                        </dd>
                      </div>
                    </div>
                  </>
                )}
              </dl>
              {blocked && pending && (
                <p className="text-red-700">
                  有欠款或平台轉帳尚未結算，暫時無法開始付款。
                </p>
              )}
              {summary.isError && pending && (
                <ErrorPanel
                  error={summary.error}
                  onRetry={() => void summary.refetch()}
                />
              )}
            </div>
            {!deposit && (pending || processing) && (
              <section className="overflow-hidden rounded-xl border border-slate-200">
                {valid && !stale && (
                  <div
                    aria-live="polite"
                    className="flex flex-wrap items-center justify-between gap-2 bg-[#1f2a44] px-4 py-3 text-white"
                  >
                    <div className="flex items-center gap-2">
                      <ArrowUpRight className="size-5 text-sky-300" />
                      <span>{pending ? "預計匯款" : "核定匯款"}</span>
                    </div>
                    <strong className="text-2xl tracking-tight tabular-nums">
                      NT$ {format(Number(cash) + Number(coins) / 10)}
                    </strong>
                    {Number(coins) > 0 && (
                      <p className="w-full text-right text-xs text-slate-200">
                        現金 NT$ {format(cash)} ＋ {format(coins)} 金幣（折合
                        NT$ {format(Number(coins) / 10)}）
                      </p>
                    )}
                  </div>
                )}
                <div className="space-y-3 p-4">
                  <h3 className="flex items-center gap-2 font-semibold">
                    <Landmark className="size-4 text-blue-700" />
                    賣家收款帳戶
                  </h3>
                  {bank ? (
                    <dl className="grid grid-cols-[3rem_1fr] gap-y-2 break-all">
                      <dt className="text-slate-500">銀行</dt>
                      <dd>
                        {bank.bankCode}　{bank.bankName}
                      </dd>
                      <dt className="text-slate-500">戶名</dt>
                      <dd>{bank.bankAccountName}</dd>
                      <dt className="text-slate-500">帳號</dt>
                      <dd className="font-mono font-semibold tracking-wide">
                        {bank.bankAccount}
                      </dd>
                    </dl>
                  ) : (
                    <p className="text-red-700">
                      {data.bankChanged
                        ? "核准後收款資料已變更"
                        : "賣家收款資料不完整"}
                      ，請勿匯款。
                    </p>
                  )}
                  <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    {mock
                      ? pending
                        ? "確認後約 5 秒自動完成模擬匯款，不會實際轉帳。請勿人工匯款。"
                        : "模擬匯款處理中，系統將自動結案。請勿人工匯款。"
                      : pending
                        ? "開始付款只會鎖定金額。請等申請進入付款處理中後再人工匯款。"
                        : "請核對處理人及銀行紀錄，避免重複匯款。結果不明時請先查帳。"}
                  </p>
                </div>
              </section>
            )}
            <ReviewHistory row={r} />
            {change.isError ? (
              <p role="alert" className="text-red-700">
                操作未獲確認。請關閉後重新查核申請及銀行紀錄，勿重複付款。
                {change.error.message}
              </p>
            ) : stale && r.status !== "completed" ? (
              <p role="alert">申請已更新，請關閉後重新開啟。</p>
            ) : (
              (pending || (processing && !mock)) && (
                <>
                  {pending && (
                    <div className="space-y-2">
                      <div className="flex gap-3">
                        <label className="flex-1">
                          {deposit ? "實收入帳金額（NT$）" : "核定現金（NT$）"}
                          <input
                            className={field}
                            inputMode="decimal"
                            value={cash}
                            disabled={!!confirm}
                            onChange={(e) => setCash(e.target.value)}
                          />
                        </label>
                        {r.wallet === "revenue" && (
                          <label className="flex-1">
                            核定金幣
                            <input
                              className={field}
                              inputMode="numeric"
                              value={coins}
                              disabled={!!confirm}
                              onChange={(e) => setCoins(e.target.value)}
                            />
                          </label>
                        )}
                      </div>
                      <p
                        className={
                          valid
                            ? "text-xs text-slate-500"
                            : "text-xs text-red-700"
                        }
                      >
                        僅可減額，總額為零請拒絕申請。
                        {deposit
                          ? "最多兩位小數。"
                          : "現金限整元，金幣限 10 的倍數，不可互換。"}
                      </p>
                    </div>
                  )}
                  <label>
                    審核說明（賣家可見，拒絕時必填）
                    <textarea
                      className={field}
                      maxLength={2000}
                      value={note}
                      disabled={!!confirm}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  {!confirm ? (
                    <div className="flex justify-end gap-2">
                      {pending && (
                        <Button
                          variant="outline"
                          className="text-red-700"
                          disabled={!note.trim() || disabled}
                          onClick={() => prepare("rejected")}
                        >
                          拒絕申請
                        </Button>
                      )}
                      <Button
                        disabled={
                          disabled || (pending && (!valid || !canStart))
                        }
                        onClick={() => prepare(approve)}
                      >
                        {label}
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <p className="flex items-center gap-2 font-semibold">
                        <AlertTriangle className="size-4" />
                        {actionLabel}　
                        {confirm === "rejected"
                          ? amounts(r.requestedCash, r.requestedCoins)
                          : amounts(cash, coins)}
                      </p>
                      <label className="flex items-start gap-2">
                        <input
                          className="mt-1"
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => setChecked(e.target.checked)}
                        />
                        {confirm === "rejected"
                          ? "已核對拒絕原因，確認拒絕此申請。"
                          : deposit
                            ? "已核對銀行實收金額，確認入帳。"
                            : mock
                              ? "已核對收款帳戶及金額，確認模擬匯款。"
                              : processing
                                ? "已核對銀行紀錄，確認本筆已付款成功。"
                                : "已核對收款帳戶及金額，確認鎖定，尚未匯款。"}
                      </label>
                      {confirm === "processing" &&
                        bankVersion !== bank?.version && (
                          <p role="alert">收款資料已更新，請返回重新核對。</p>
                        )}
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          disabled={change.isPending}
                          onClick={() => setConfirm(undefined)}
                        >
                          返回
                        </Button>
                        <Button
                          disabled={
                            disabled ||
                            !checked ||
                            (confirm === "processing" &&
                              (!canStart || bankVersion !== bank?.version))
                          }
                          onClick={() => change.mutate(confirm)}
                        >
                          {change.isPending ? "處理中…" : "確認送出"}
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
