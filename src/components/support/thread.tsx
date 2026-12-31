import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { ArrowDown, ArrowLeft } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import {
  customer,
  historyPath,
  key as buyerKey,
  sellerKey,
  sellerRoot,
  mutate,
  root,
  type HistoryPage,
  type Conversation,
  type Message,
} from "@/lib/support";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Feedback, ErrorPanel, Loading } from "@/components/feedback";
import { Bubble, date, type Action } from "./message";
import { Composer, type Target } from "./composer";

export function Thread({ room, back, seller = false }: { seller?: boolean; room: Conversation; back: () => void }) {
  const id = room.id;
  const key = seller ? sellerKey : buyerKey;
  const base = seller ? sellerRoot : root + "/sync";
  const client = useQueryClient();
  const [target, setTarget] = useState<Target>();
  const [remove, setRemove] = useState<Message>();
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [anchor, setAnchor] = useState("");
  const [away, setAway] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const bottom = useRef(true);
  const before = useRef<number | null>(null);
  const history = useInfiniteQuery({
    queryKey: [...key, "history", id, anchor],
    initialPageParam: anchor ? "/around/" + anchor + "?limit=15" : "?limit=40",
    queryFn: ({ pageParam, signal }) =>
      api.request<HistoryPage>(historyPath(id, base) + pageParam, { signal }),
    getNextPageParam: (p) =>
      p.olderCursor
        ? "?limit=40&before=" + encodeURIComponent(p.olderCursor)
        : undefined,
    getPreviousPageParam: (p) =>
      p.newerCursor
        ? "?limit=40&after=" + encodeURIComponent(p.newerCursor)
        : undefined,
    gcTime: 0,
  });
  const messages = (
    history.data?.pages.flatMap((p) => p.messages) ?? []
  ).reverse();
  const newest = messages.at(-1);
  function latest() {
    bottom.current = true;
    setAway(false);
    setAnchor("");
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }
  const positioned = useRef("");
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !history.data) return;
    if (before.current !== null && !history.isFetchingNextPage) {
      el.scrollTop += el.scrollHeight - before.current;
      before.current = null;
    } else if (anchor && positioned.current !== anchor) {
      document
        .getElementById("chat-" + anchor)
        ?.scrollIntoView?.({ block: "center" });
      positioned.current = anchor;
    } else if (!anchor && bottom.current) el.scrollTop = el.scrollHeight;
  }, [history.data, history.isFetchingNextPage, anchor]);
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const read = useMutation({
    mutationFn: () =>
      api.request(base + "/message/" + id + "/read", {
        method: "PUT",
        body: JSON.stringify(seller ? { throughMessageId: newest?.id } : { readerType: "admin" }),
      }),
    onSuccess: () => {
      void refresh();
    },
  });
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  const unread = messages
    .slice()
    .reverse()
    .find((m) => m.senderType === (seller ? "seller" : "user") && !m.isRead)?.id;
  const unreadKey = unread || (room.totalUnread && newest ? newest.id : "");
  const acknowledged = useRef("");
  useEffect(() => {
    if (
      visible &&
      !away &&
      !anchor &&
      unreadKey &&
      unreadKey !== acknowledged.current &&
      !read.isPending
    ) {
      acknowledged.current = unreadKey;
      read.mutate();
    }
  }, [visible, away, anchor, unreadKey, read.isPending]);
  const deletion = useMutation({
    mutationFn: (m: Message) => mutate(id, m, undefined, base),
    onSuccess: () => {
      if (target?.message.id === remove?.id) setTarget(undefined);
      setRemove(undefined);
      void refresh();
    },
    onError: (e) => {
      setRemove(undefined);
      setNotice({ message: errorMessage(e), error: true });
      void refresh();
    },
  });
  async function action(kind: Action, m: Message) {
    setNotice(undefined);
    if (kind === "delete") setRemove(m);
    else if (kind === "copy") {
      try {
        await navigator.clipboard.writeText(m.content!);
        setNotice({ message: "已複製訊息" });
      } catch {
        setNotice({ message: "無法複製訊息", error: true });
      }
    } else if (kind === "jump") {
      const quote = m.replyTo!;
      const original = document.getElementById("chat-" + quote.id);
      if (original) {
        original.scrollIntoView?.({ block: "center" });
        original.animate?.(
          [{ backgroundColor: "#fef3c7" }, { backgroundColor: "transparent" }],
          1500,
        );
      } else {
        positioned.current = "";
        setAnchor(quote.id);
      }
    } else setTarget({ mode: kind, message: m });
  }
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="返回對話列表"
          onClick={back}
        >
          <ArrowLeft />
        </Button>
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{customer(room)}</h2>
          <p className="truncate text-xs text-slate-500">
            {room.user.email || room.user.id}
          </p>
        </div>
        {(away || anchor) && (
          <Button className="ml-auto" variant="outline" onClick={latest}>
            <ArrowDown />
            {unread ? "有新訊息" : "回到最新"}
          </Button>
        )}
      </header>
      {notice && (
        <Feedback {...notice} onDismiss={() => setNotice(undefined)} />
      )}
      {read.isError && (
        <Button variant="outline" onClick={() => read.mutate()}>
          標記已讀失敗，重試
        </Button>
      )}
      <div
        ref={box}
        className="min-h-0 flex-1 overflow-y-auto bg-[#f3f6fa] px-4 py-3 [overflow-anchor:none] sm:px-6"
        onLoadCapture={() => {
          if (bottom.current && !anchor && box.current)
            box.current.scrollTop = box.current.scrollHeight;
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          bottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 70;
          setAway(!bottom.current);
        }}
      >
        {history.isPending ? (
          <Loading label="載入訊息中" />
        ) : history.error ? (
          <ErrorPanel error={history.error} onRetry={() => history.refetch()} />
        ) : (
          <>
            {history.hasNextPage && (
              <Button
                variant="outline"
                className="mx-auto flex"
                disabled={history.isFetching}
                onClick={() => {
                  before.current = box.current!.scrollHeight;
                  void history.fetchNextPage();
                }}
              >
                載入較舊訊息
              </Button>
            )}
            {messages.map((m, i) => (
              <div key={m.id}>
                {(!i ||
                  date(messages[i - 1].createdAt) !== date(m.createdAt)) && (
                  <p className="py-3 text-center text-xs text-slate-500">
                    {date(m.createdAt)}
                  </p>
                )}
                <Bubble
                  message={m}
                  highlight={m.id === anchor}
                  onAction={action}
                />
              </div>
            ))}
            {history.hasPreviousPage && (
              <Button
                variant="outline"
                className="mx-auto flex"
                disabled={history.isFetching}
                onClick={() => history.fetchPreviousPage()}
              >
                載入較新訊息
              </Button>
            )}
            {!newest && (
              <p className="text-center text-sm text-slate-500">{seller ? "尚無訊息，傳送第一則訊息即可開始對話。" : "尚無訊息"}</p>
            )}
          </>
        )}
      </div>
      {!history.error && (!seller || !history.isPending) && (
        <Composer
          base={base}
          id={id}
          target={target}
          clear={() => setTarget(undefined)}
          done={() => {
            latest();
            void refresh();
          }}
        />
      )}
      <Dialog
        open={!!remove}
        onOpenChange={(v) => {
          if (!v) setRemove(undefined);
        }}
      >
        <DialogContent>
          <DialogTitle>刪除訊息？</DialogTitle>
          <DialogDescription>
            所有人將看到「此訊息已刪除」。此操作無法復原。
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemove(undefined)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={deletion.isPending}
              onClick={() => remove && deletion.mutate(remove)}
            >
              確認刪除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
