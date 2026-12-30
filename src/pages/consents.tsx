import { StatusCount } from "@/components/status-count";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileText,
  Upload,
  Eye,
  Download,
  CircleCheck,
  ShieldCheck,
  ShieldOff,
  Info,
  LoaderCircle,
  FileUp,
  Search,
  ChevronLeft,
  ChevronRight,
  History,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Feedback, Loading, ErrorPanel } from "@/components/feedback";
import { environmentName } from "@/components/layout";
import { ApiError, consentApi, errorMessage } from "@/lib/api";
import { dateTime, bytes } from "@/lib/format";
import type { ConsentVersion, VersionFilter } from "@/lib/types";

type Notice = { message: string; error?: boolean };
type Action =
  | { type: "publish"; version: ConsentVersion; revision: number }
  | { type: "enforcement"; enabled: boolean; revision: number };
function StatusBadge({
  version,
  currentId,
}: {
  version: ConsentVersion;
  currentId?: string;
}) {
  if (version.id === currentId)
    return (
      <Badge className="rounded-md border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-700">
        目前生效
      </Badge>
    );
  if (!version.publishedAt)
    return (
      <Badge
        variant="outline"
        className="rounded-md border-amber-200 bg-amber-50 px-2 py-1 text-amber-800"
      >
        草稿
      </Badge>
    );
  return (
    <Badge
      variant="outline"
      className="rounded-md bg-slate-50 px-2 py-1 text-slate-500"
    >
      已發布
    </Badge>
  );
}

export function ConsentPage() {
  const query = useQueryClient();
  const [filter, setFilter] = useState<VersionFilter>("all");
  const [page, setPage] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [preview, setPreview] = useState<ConsentVersion | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const download = useMutation({
    mutationFn: async (version: ConsentVersion) => {
      const html = await consentApi.preview(version.id);
      const url = URL.createObjectURL(
        new Blob([html], { type: "text/html;charset=utf-8" }),
      );
      const link = document.createElement("a");
      try {
        link.href = url;
        link.download = `user-consent-${version.version.replace(/[^a-zA-Z0-9._-]/g, "_")}.html`;
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    },
    onError: (error) =>
      setNotice({ message: "下載失敗，" + errorMessage(error), error: true }),
  });
  function downloadButton(version: ConsentVersion, active = false) {
    const loading = download.isPending && download.variables.id === version.id;
    return (
      <Button
        variant={active ? "outline" : "ghost"}
        className={active ? "h-9 gap-2" : "text-slate-600"}
        disabled={download.isPending}
        aria-busy={loading}
        onClick={() => download.mutate(version)}
      >
        {loading ? <LoaderCircle className="animate-spin" /> : <Download />}
        下載
        <span className="sr-only">
          {active ? "目前生效版本" : "版本"} {version.version}
        </span>
      </Button>
    );
  }
  const policy = useQuery({
    queryKey: ["consent", "policy"],
    queryFn: ({ signal }) => consentApi.policy(signal),
  });
  const versions = useQuery({
    queryKey: ["consent", "versions", page, filter],
    queryFn: ({ signal }) => consentApi.versions(page, filter, signal),
  });
  const invalidate = () => query.invalidateQueries({ queryKey: ["consent"] });
  const mutation = useMutation({
    mutationFn: (next: Action) =>
      next.type === "publish"
        ? consentApi.publish(next.version.id, next.revision)
        : consentApi.enforcement(next.enabled, next.revision),
    onSuccess: (data, next) => {
      query.setQueryData(["consent", "policy"], data);
      setAction(null);
      setConfirmed(false);
      setNotice({
        message:
          next.type === "publish"
            ? `版本 ${next.version.version} 已正式發布。`
            : data.enforcementEnabled
              ? "已啟用強制同意，尚未同意目前版本的用戶需同意後才能繼續。"
              : "已停用強制同意，既有同意紀錄會完整保留。",
      });
      void invalidate();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setAction(null);
        setNotice({ message: errorMessage(error), error: true });
        void invalidate();
      }
    },
  });
  function startAction(next: Action) {
    mutation.reset();
    setConfirmed(false);
    setAction(next);
  }
  const current = policy.data?.currentVersion;
  const busy = mutation.isPending;
  return (
    <section className="space-y-6" aria-labelledby="consent-title">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h1
            id="consent-title"
            className="text-[26px] font-semibold tracking-tight"
          >
            用戶同意書管理
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            管理版本、預覽內容，並決定何時要求用戶重新同意。
          </p>
        </div>
        <Button
          className="h-10 gap-2 px-4"
          onClick={() => setUploadOpen(true)}
          disabled={policy.isPending || policy.isError}
        >
          <Upload className="size-4" />
          上傳新版本
        </Button>
      </div>
      {notice && <Feedback {...notice} onDismiss={() => setNotice(null)} />}
      {policy.isPending ? (
        <div className="rounded-xl border bg-white p-6">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mt-5 h-8 w-3/5" />
          <Skeleton className="mt-5 h-4 w-2/5" />
        </div>
      ) : policy.isError ? (
        <ErrorPanel
          error={policy.error}
          onRetry={() => {
            void policy.refetch();
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-5 p-6 md:p-7">
            <div className="flex min-w-0 items-start gap-4">
              <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-blue-50 text-[#426ca7]">
                <FileText className="size-6" />
              </div>
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-medium text-slate-500">
                    目前生效版本
                  </span>
                  {current && (
                    <Badge
                      variant="outline"
                      className="rounded-md bg-slate-50 font-mono text-xs font-normal"
                    >
                      {current.version}
                    </Badge>
                  )}
                </div>
                <h2 className="text-lg font-semibold leading-7">
                  {current?.title || "尚未發布同意書"}
                </h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  {current
                    ? `發布於 ${dateTime(current.publishedAt)}`
                    : "上傳並預覽文件後，即可發布第一個版本。"}
                </p>
              </div>
            </div>
            {current && (
              <div className="flex flex-wrap gap-2">
                {" "}
                <Button
                  variant="outline"
                  className="h-9 gap-2"
                  onClick={() => setPreview(current)}
                >
                  <Eye />
                  預覽內容
                </Button>
                {downloadButton(current, true)}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-5 border-t border-slate-100 bg-slate-50/70 px-6 py-5 md:px-7">
            <div className="flex items-start gap-3">
              {policy.data?.enforcementEnabled ? (
                <ShieldCheck className="mt-0.5 size-5 text-emerald-600" />
              ) : (
                <ShieldOff className="mt-0.5 size-5 text-slate-400" />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold">強制同意</p>
                  <Badge
                    variant="outline"
                    className={`rounded-md text-xs ${policy.data?.enforcementEnabled ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "bg-white text-slate-500"}`}
                  >
                    {policy.data?.enforcementEnabled ? "已啟用" : "未啟用"}
                  </Badge>
                </div>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  {policy.data?.enforcementEnabled
                    ? "尚未同意目前版本的用戶，需先完成同意才能繼續使用 App。"
                    : "目前不會限制用戶使用 App。啟用前請確認新版 App 已發布。"}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              className="h-9 bg-white"
              disabled={!current || busy || policy.isFetching}
              onClick={() =>
                startAction({
                  type: "enforcement",
                  enabled: !policy.data!.enforcementEnabled,
                  revision: policy.data!.policyRevision,
                })
              }
            >
              {policy.data?.enforcementEnabled
                ? "停用強制同意"
                : "啟用強制同意"}
            </Button>
          </div>
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div className="flex items-center gap-2.5">
            <History className="size-[18px] text-slate-500" />
            <h2 className="text-base font-semibold">版本紀錄</h2>
            {versions.data && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                {versions.data.total}
              </span>
            )}
          </div>
          <div
            role="group"
            aria-label="版本狀態篩選"
            className="flex rounded-lg bg-slate-100 p-1"
          >
            {(
              [
                { value: "all", label: "全部版本" },
                { value: "draft", label: "草稿" },
                { value: "published", label: "已發布" },
              ] as const
            ).map((item) => (
              <button
                key={item.value}
                aria-pressed={filter === item.value}
                onClick={() => {
                  setFilter(item.value);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-sm transition ${filter === item.value ? "bg-white font-medium text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"}`}
              >
                {item.label}
                <StatusCount value={versions.data?.counts?.[item.value]} />
              </button>
            ))}
          </div>
        </div>
        {versions.isPending ? (
          <Loading label="正在載入版本紀錄" />
        ) : versions.isError ? (
          <div className="p-5">
            <ErrorPanel
              error={versions.error}
              onRetry={() => {
                void versions.refetch();
              }}
            />
          </div>
        ) : versions.data.versions.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-slate-50">
              <Search className="size-6 text-slate-400" />
            </div>
            <h3 className="text-base font-medium">
              {filter === "draft"
                ? "目前沒有草稿"
                : filter === "published"
                  ? "尚無已發布版本"
                  : "尚未建立任何版本"}
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              上傳 HTML 文件，開始建立第一份同意書。
            </p>
            <Button
              variant="outline"
              className="mt-5"
              onClick={() => setUploadOpen(true)}
              disabled={policy.isError}
            >
              <Upload />
              上傳新版本
            </Button>
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                  <TableHead className="min-w-[270px] pl-6 text-sm">
                    版本與文件名稱
                  </TableHead>
                  <TableHead className="min-w-[100px] text-sm">狀態</TableHead>
                  <TableHead className="min-w-[155px] text-sm">
                    建立時間
                  </TableHead>
                  <TableHead className="min-w-[155px] text-sm">
                    發布時間
                  </TableHead>
                  <TableHead className="pr-6 text-right text-sm">
                    操作
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {versions.data.versions.map((version) => (
                  <TableRow key={version.id} className="h-[88px]">
                    <TableCell className="pl-6">
                      <div className="flex items-center gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-400">
                          <FileText className="size-[18px]" />
                        </div>
                        <div>
                          <p className="font-mono text-sm font-medium text-slate-800">
                            {version.version}
                          </p>
                          <p
                            className="mt-1 max-w-[320px] truncate text-sm text-slate-500"
                            title={version.title}
                          >
                            {version.title}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge version={version} currentId={current?.id} />
                    </TableCell>
                    <TableCell className="text-sm tabular-nums text-slate-500">
                      {dateTime(version.createdAt)}
                    </TableCell>
                    <TableCell className="text-sm tabular-nums text-slate-500">
                      {dateTime(version.publishedAt)}
                    </TableCell>
                    <TableCell className="pr-6">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          className="text-slate-600"
                          onClick={() => setPreview(version)}
                        >
                          <Eye />
                          預覽
                          <span className="sr-only">
                            版本 {version.version}
                          </span>
                        </Button>
                        {downloadButton(version)}
                        {!version.publishedAt && (
                          <Button
                            variant="outline"
                            disabled={!policy.data || policy.isFetching || busy}
                            onClick={() =>
                              startAction({
                                type: "publish",
                                version,
                                revision: policy.data!.policyRevision,
                              })
                            }
                          >
                            發布
                            <span className="sr-only">
                              版本 {version.version}
                            </span>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 text-sm text-slate-500">
              <span>共 {versions.data.total} 個版本</span>
              <div className="flex items-center gap-3">
                <span className="tabular-nums">
                  第 {page} / {Math.max(1, versions.data.totalPages)} 頁
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="上一頁"
                  disabled={page === 1 || versions.isFetching}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="下一頁"
                  disabled={
                    page >= versions.data.totalPages || versions.isFetching
                  }
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
      <p className="flex items-start gap-2 text-sm leading-6 text-slate-500">
        <Info className="mt-1 size-4 shrink-0 text-slate-400" />
        已發布的文件會永久保留。需要修正內容時，請上傳並發布新的版本。
      </p>
      {uploadOpen && (
        <UploadDialog
          title={current?.title}
          onClose={() => setUploadOpen(false)}
          onUploaded={(version) => {
            setUploadOpen(false);
            setFilter("draft");
            setPage(1);
            setNotice({
              message: `版本 ${version.version} 已儲存為草稿，預覽確認後即可發布。`,
            });
            void invalidate();
            setPreview(version);
          }}
        />
      )}
      {preview && (
        <PreviewDialog
          version={preview}
          onClose={() => setPreview(null)}
          onPublish={
            !preview.publishedAt && policy.data && !policy.isFetching
              ? () => {
                  setPreview(null);
                  startAction({
                    type: "publish",
                    version: preview,
                    revision: policy.data!.policyRevision,
                  });
                }
              : undefined
          }
        />
      )}
      <AlertDialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open && !busy) setAction(null);
        }}
      >
        <AlertDialogContent className="max-h-[94dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {action?.type === "publish"
                ? "發布這個版本？"
                : action?.enabled
                  ? "啟用強制同意？"
                  : "停用強制同意？"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 leading-7">
                <p>
                  此操作會套用至
                  <span className="font-semibold text-slate-900">
                    {environmentName}
                  </span>
                  。
                </p>
                {action?.type === "publish" ? (
                  <>
                    <div className="rounded-lg border bg-slate-50 p-4 text-slate-700">
                      <p className="font-mono font-medium">
                        {action.version.version}
                      </p>
                      <p className="mt-1">{action.version.title}</p>
                    </div>
                    <p>
                      {policy.data?.enforcementEnabled
                        ? "發布後，尚未同意這個版本的用戶，需重新閱讀並同意後才能繼續使用 App。"
                        : "發布後將取代目前版本；強制同意維持未啟用。"}
                    </p>
                  </>
                ) : (
                  <p>
                    {action?.enabled
                      ? "尚未同意目前版本的用戶，將需要先閱讀並同意，才能繼續使用 App。請確認新版 App 已發布。"
                      : "停用後，用戶不需先同意目前版本即可使用 App。既有同意紀錄不會被刪除。"}
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {action?.type === "publish" && (
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-4 text-sm leading-6">
              <Checkbox
                checked={confirmed}
                onCheckedChange={(value) => setConfirmed(value === true)}
                className="mt-1"
              />
              我已預覽並確認文件內容，準備正式發布。
            </label>
          )}
          {mutation.isError && (
            <Feedback error message={errorMessage(mutation.error)} />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
            <Button
              disabled={
                busy || !action || (action.type === "publish" && !confirmed)
              }
              onClick={() => {
                if (action) mutation.mutate(action);
              }}
            >
              {busy && <LoaderCircle className="animate-spin" />}
              {busy
                ? "處理中…"
                : action?.type === "publish"
                  ? "確認發布"
                  : action?.enabled
                    ? "確認啟用"
                    : "確認停用"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function UploadDialog({
  title,
  onClose,
  onUploaded,
}: {
  title?: string;
  onClose: () => void;
  onUploaded: (version: ConsentVersion) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [html, setHtml] = useState("");
  const [version, setVersion] = useState("");
  const [name, setName] = useState(
    title || "水滴平台服務條款與會員積點回饋協議",
  );
  const [error, setError] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (document: File) =>
      consentApi.upload(document, version.trim(), name.trim()),
    onSuccess: onUploaded,
    onError: (failure) => setError(errorMessage(failure)),
  });
  const busy = upload.isPending || readingFile;
  const contentSize = new TextEncoder().encode(html).byteLength;
  async function choose(next?: File) {
    setError("");
    if (!next) return;
    if (!/\.html$/i.test(next.name)) {
      setError("請選擇 .html 格式的檔案。");
      return;
    }
    if (!next.size || next.size > 2 * 1024 * 1024) {
      setError("檔案需大於 0 bytes，且不可超過 2 MiB。");
      return;
    }
    setReadingFile(true);
    try {
      const content = new TextDecoder("utf-8", { fatal: true }).decode(
        await next.arrayBuffer(),
      );
      setHtml(content);
      setFile(next);
    } catch {
      setError("無法讀取檔案，請確認檔案使用 UTF-8 編碼。");
    } finally {
      setReadingFile(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className="max-h-[94dvh] overflow-y-auto sm:max-w-[860px]"
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>上傳新版本</DialogTitle>
          <DialogDescription>
            可直接編輯
            HTML，或匯入檔案後修改。文件先儲存為草稿，預覽確認後再正式發布。
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            setError("");
            try {
              if (!version.trim() || !name.trim())
                throw new Error("請填寫版本編號與文件名稱。");
              if (!html.trim())
                throw new Error("請輸入 HTML 內容，或匯入 HTML 檔案。");
              if (contentSize > 2 * 1024 * 1024)
                throw new Error("HTML 內容不可超過 2 MiB。");
              if (
                !/<html(?:\s|>)/i.test(html) ||
                !/<body(?:\s|>)/i.test(html) ||
                !/<\/html\s*>/i.test(html) ||
                html.includes("\0")
              )
                throw new Error(
                  "請輸入完整的 HTML 文件（含 html 與 body 標籤）。",
                );
              if (
                /<script\b/i.test(html) ||
                /\s+on[a-z]+\s*=/i.test(html) ||
                /javascript\s*:/i.test(html)
              )
                throw new Error(
                  "HTML 僅需文字與 CSS，請移除 JavaScript 後再上傳。",
                );
              upload.mutate(
                new File([html], file?.name || "user-consent.html", {
                  type: "text/html",
                }),
              );
            } catch (failure) {
              setError(
                failure instanceof Error ? failure.message : "無法儲存內容。",
              );
            }
          }}
        >
          {error && <Feedback error message={error} />}
          <div className="space-y-2">
            <Label htmlFor="version">
              版本編號 <span className="text-red-600">*</span>
            </Label>
            <Input
              id="version"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              placeholder="例如 2026-12-02.1"
              required
              pattern="[A-Za-z0-9._-]+"
              maxLength={80}
              disabled={busy}
              className="h-10"
            />
            <p className="text-xs leading-5 text-slate-500">
              使用英數字、點、底線或連字號，版本編號不可重複。
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="title">
              文件名稱 <span className="text-red-600">*</span>
            </Label>
            <Input
              id="title"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={200}
              disabled={busy}
              className="h-10"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="html-file">匯入 HTML 檔案（選填）</Label>
            <input
              ref={input}
              id="html-file"
              type="file"
              accept=".html,text/html"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                void choose(e.target.files?.[0]);
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (input.current) input.current.value = "";
                input.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!busy) {
                  if (e.dataTransfer.files.length > 1) {
                    setError("每次只能上傳一個檔案。");
                  } else {
                    void choose(e.dataTransfer.files[0]);
                  }
                }
              }}
              className={`flex min-h-24 w-full flex-col items-center justify-center rounded-xl border border-dashed p-5 transition ${dragging ? "border-blue-500 bg-blue-50" : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"}`}
            >
              <FileUp className="mb-3 size-6 text-slate-400" />
              <span className="text-sm font-medium text-slate-700">
                點選或拖曳檔案，將內容載入下方編輯器
              </span>
              <span className="mt-1.5 text-xs text-slate-500">
                UTF-8 編碼・最大 2 MiB
              </span>
            </button>
            {file && (
              <div className="flex items-center gap-3 rounded-lg border bg-slate-50 px-3 py-2.5">
                <FileText className="size-4 shrink-0 text-blue-600" />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {file.name}
                </span>
                <span className="text-xs text-slate-500">
                  {bytes(file.size)}
                </span>
              </div>
            )}
            <p className="text-xs leading-5 text-slate-500">
              匯入會取代目前編輯內容；儲存時以編輯器中的內容為準。
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="html-content">
                HTML 內容 <span className="text-red-600">*</span>
              </Label>
              <span
                className={`text-xs ${contentSize > 2 * 1024 * 1024 ? "text-red-600" : "text-slate-500"}`}
              >
                {bytes(contentSize)} / 2 MiB
              </span>
            </div>
            <textarea
              id="html-content"
              value={html}
              onChange={(event) => setHtml(event.target.value)}
              disabled={busy}
              required
              rows={14}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-describedby="html-content-help"
              placeholder={
                '<!DOCTYPE html>\n<html lang="zh-Hant">\n<head><meta charset="UTF-8"><style>body { font-family: sans-serif; }</style></head>\n<body>\n  <h1>用戶同意書</h1>\n  <p>請在此輸入條款內容。</p>\n</body>\n</html>'
              }
              className="w-full resize-y rounded-lg border border-input bg-white p-3 font-mono text-sm leading-6 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50"
            />
            <p
              id="html-content-help"
              className="text-xs leading-5 text-slate-500"
            >
              可直接輸入或貼上完整 HTML，也可修改匯入的內容。僅包含文字與
              CSS，無需加入 JavaScript。
            </p>
          </div>
          <DialogFooter className="border-t pt-5">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              取消
            </Button>
            <Button type="submit" disabled={busy || !html.trim()}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Upload />}
              {readingFile
                ? "讀取檔案中…"
                : upload.isPending
                  ? "儲存中…"
                  : "儲存草稿並預覽"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PreviewDialog({
  version,
  onClose,
  onPublish,
}: {
  version: ConsentVersion;
  onClose: () => void;
  onPublish?: () => void;
}) {
  const preview = useQuery({
    queryKey: ["consent", "preview", version.id],
    queryFn: ({ signal }) => consentApi.preview(version.id, signal),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="flex h-[90dvh] max-h-[94dvh] w-[96vw] flex-col sm:max-w-[960px]">
        <DialogHeader>
          <DialogTitle>同意書預覽</DialogTitle>
          <DialogDescription className="pr-5">
            {version.title}
            <span className="ml-2 font-mono">{version.version}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border bg-slate-50">
          {preview.isPending ? (
            <Loading label="正在載入文件" />
          ) : preview.isError ? (
            <ErrorPanel
              error={preview.error}
              onRetry={() => {
                void preview.refetch();
              }}
            />
          ) : (
            <iframe
              title={`版本 ${version.version} 預覽`}
              sandbox=""
              srcDoc={previewDocument(preview.data)}
              className="h-full min-h-0 w-full bg-white"
            />
          )}
        </div>
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-slate-500">
            {bytes(version.byteSize)}・
            {version.publishedAt
              ? `已發布 ${dateTime(version.publishedAt)}`
              : "尚未發布的草稿"}
          </span>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              關閉
            </Button>
            {onPublish && (
              <Button onClick={onPublish} disabled={!preview.isSuccess}>
                <CircleCheck />
                發布這個版本
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function previewDocument(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content =
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
  document.head.prepend(policy);
  return "<!doctype html>" + document.documentElement.outerHTML;
}
