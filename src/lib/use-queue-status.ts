import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";

export function useQueueStatus<T extends string>(
  tabs: Record<T, string>,
  fallback: NoInfer<T>,
  excluded?: NoInfer<T>,
) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("status");
  const status =
    raw && raw !== excluded && Object.hasOwn(tabs, raw) ? (raw as T) : fallback;

  useEffect(() => {
    if (raw === status) return;
    const next = new URLSearchParams(params);
    next.set("status", status);
    next.delete("page");
    setParams(next, { replace: true });
  }, [params, raw, setParams, status]);

  function select(value: string) {
    const next = new URLSearchParams(params);
    next.set("status", value);
    next.delete("page");
    setParams(next);
  }
  return [status, select] as const;
}
