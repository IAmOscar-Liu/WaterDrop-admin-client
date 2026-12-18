import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { key, listen, root } from "@/lib/support";
import { api } from "@/lib/api";

const SupportContext = createContext({ live: false, totalUnread: 0 });
export const useSupport = () => useContext(SupportContext);

export function SupportProvider({ children }: { children: ReactNode }) {
  const live = useSupportEvents();
  const { data } = useQuery({
    queryKey: [...key, "unread"],
    queryFn: ({ signal }) =>
      api.request<{ totalUnread: number }>(root + "/sync/support-unread", {
        signal,
      }),
    staleTime: 0,
  });
  return (
    <SupportContext.Provider
      value={{ live, totalUnread: data?.totalUnread ?? 0 }}
    >
      {children}
    </SupportContext.Provider>
  );
}

export function UnreadBadge({
  count,
  className = "",
}: {
  count?: number;
  className?: string;
}) {
  const { totalUnread } = useSupport();
  const n = count ?? totalUnread;
  if (!n) return null;
  return (
    <span
      aria-label={n + " 則未讀訊息"}
      className={`inline-flex min-w-5 shrink-0 justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold leading-5 text-white tabular-nums ${className}`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

function useSupportEvents() {
  const client = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let retry: number | undefined, timer: number | undefined;
    function schedule() {
      if (timer === undefined)
        timer = window.setTimeout(() => {
          timer = undefined;
          void client.invalidateQueries({ queryKey: key });
        }, 180);
    }
    async function connect() {
      try {
        await listen(signal, () => {
          if (!signal.aborted) {
            setLive(true);
            schedule();
          }
        });
      } catch {
        /* On disconnect refresh via polling while the stream reconnects. */
      }
      if (!signal.aborted) {
        setLive(false);
        retry = window.setTimeout(connect, 4000);
      }
    }
    void connect();
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(retry);
    };
  }, [client]);
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (!document.hidden) void client.invalidateQueries({ queryKey: key });
      },
      live ? 60000 : 8000,
    );
    return () => clearInterval(timer);
  }, [live, client]);
  return live;
}
