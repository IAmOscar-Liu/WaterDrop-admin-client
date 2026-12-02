import {
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  LoaderCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, errorMessage } from "@/lib/api";
export function Feedback({
  message,
  error = false,
  onDismiss,
}: {
  message: string;
  error?: boolean;
  onDismiss?: () => void;
}) {
  const Icon = error ? AlertCircle : CheckCircle2;
  return (
    <div
      role={error ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span className="flex-1 leading-6">{message}</span>
      {onDismiss && (
        <button
          onClick={onDismiss}
          aria-label="關閉提示"
          className="px-1 text-lg leading-6"
        >
          ×
        </button>
      )}
    </div>
  );
}
export function ErrorPanel({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-100 bg-white p-8 text-center"
    >
      <AlertCircle className="mx-auto mb-3 size-7 text-red-500" />
      <p className="font-medium">{errorMessage(error)}</p>
      {error instanceof ApiError && error.requestId && (
        <p className="mt-2 text-sm text-muted-foreground">
          參考編號：{error.requestId}
        </p>
      )}
      <Button variant="outline" className="mt-5" onClick={onRetry}>
        <RefreshCw />
        重新載入
      </Button>
    </div>
  );
}
export function Loading({ label = "載入中" }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex min-h-40 items-center justify-center gap-3 text-sm text-muted-foreground"
    >
      <LoaderCircle className="size-5 animate-spin" />
      {label}
    </div>
  );
}
