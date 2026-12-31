import { replaceBrokenImage, MediaVideo } from "@/components/media-fallback";
import { Tooltip } from "radix-ui";
import { useEffect, useState } from "react";
import { Copy, FileDown, Pencil, Reply, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { canChange, type Attachment, type Message } from "@/lib/support";

export const clock = (value: string) =>
  new Date(value).toLocaleTimeString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  });
export const date = (value: string) =>
  new Date(value).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" });
export type Action = "edit" | "delete" | "reply" | "copy" | "jump";
function Media({ file, show }: { file: Attachment; show: () => void }) {
  const name = file.name || "附件";
  const image = file.mimeType?.startsWith("image/");
  const video = file.mimeType?.startsWith("video/");
  if (!/^https?:\/\//i.test(file.url)) return <span>附件無法開啟</span>;
  return (
    <div className="my-1 overflow-hidden rounded-lg bg-black/5">
      {image && (
        <button className="block cursor-zoom-in" onClick={show}>
          <img onError={replaceBrokenImage}
            src={file.url}
            alt={name}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="max-h-64 rounded-lg object-contain"
          />
        </button>
      )}
      {video && <MediaVideo key={file.url} src={file.url} />}
      <a
        className="flex items-center gap-2 p-2 text-xs underline"
        target="_blank"
        rel="noopener noreferrer"
        href={file.url}
        download={name}
      >
        <FileDown className="size-4 shrink-0" />
        <span className="truncate">{name}</span>
        {!!file.size && (
          <span className="shrink-0">{Math.ceil(file.size / 1024)} KB</span>
        )}
      </a>
    </div>
  );
}
function Attachments({ files }: { files: Attachment[] }) {
  const [selected, setSelected] = useState<number>();
  const images = files.filter(
    (f) => f.mimeType?.startsWith("image/") && /^https?:\/\//i.test(f.url),
  );
  const current = selected === undefined ? undefined : images[selected];
  function move(step: number) {
    if (selected !== undefined)
      setSelected((selected + step + images.length) % images.length);
  }
  return (
    <>
      {files.map((file, i) => (
        <Media
          key={i}
          file={file}
          show={() => setSelected(images.indexOf(file))}
        />
      ))}
      {current && selected !== undefined && (
        <Dialog open onOpenChange={() => setSelected(undefined)}>
          <DialogContent
            className="sm:max-w-4xl"
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") move(-1);
              if (e.key === "ArrowRight") move(1);
            }}
          >
            <DialogTitle className="truncate pr-6">
              {current.name || "圖片"}
            </DialogTitle>
            <DialogDescription className="sr-only">圖片預覽</DialogDescription>
            <img onError={replaceBrokenImage}
              className="mx-auto max-h-[70dvh] object-contain"
              src={current.url}
              alt={current.name || "圖片"}
              referrerPolicy="no-referrer"
            />
            {images.length > 1 && (
              <div className="flex justify-between text-sm">
                <button onClick={() => move(-1)}>上一張</button>
                <span>
                  {selected + 1} / {images.length}
                </span>
                <button onClick={() => move(1)}>下一張</button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
export function Bubble({
  message: m,
  onAction,
  highlight,
}: {
  message: Message;
  onAction?: (action: Action, message: Message) => void;
  highlight?: boolean;
}) {
  const right = m.senderType === "admin";
  const quote = m.replyTo;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!canChange(m) || m.mutationWindowMinutes === null) return;
    const deadline = Math.min(
      Date.parse(m.createdAt) + m.mutationWindowMinutes * 60000,
      m.mutationExpiresAt ? Date.parse(m.mutationExpiresAt) : Infinity,
    );
    const timeout = setTimeout(
      () => setNow(Date.now()),
      Math.min(2147483647, Math.max(1, deadline - Date.now() + 1)),
    );
    return () => clearTimeout(timeout);
  }, [m, now]);
  const editable = canChange(m, Math.max(now, Date.now()));
  const buttons = [
    ["reply", "回覆", Reply, true],
    ["copy", "複製", Copy, !!m.content],
    ["edit", "編輯", Pencil, editable],
    ["delete", "刪除", Trash2, editable],
  ] as const;
  return (
    <article
      id={"chat-" + m.id}
      className={`group flex flex-col gap-1 py-1.5 ${right ? "items-end" : "items-start"}`}
    >
      <div className="text-xs text-slate-500">
        {right ? (m.isOwn ? "我" : "水滴客服") : m.senderType === "seller" ? "賣家" : "用戶"} · {clock(m.createdAt)}{" "}
        {m.isEdited && !m.isDeleted && " · 已修改"}{" "}
        {right && m.isRead && " · 已讀"}
      </div>
      <div
        className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-6 shadow-sm [overflow-wrap:anywhere] md:max-w-[76%] ${highlight ? "ring-2 ring-amber-400" : ""} ${m.isDeleted ? "bg-slate-200 text-slate-500" : right ? "rounded-tr-sm bg-[#253859] text-white" : "rounded-tl-sm border border-slate-100 bg-white text-slate-900"}`}
      >
        {m.isDeleted ? (
          "此訊息已刪除"
        ) : (
          <>
            {quote && (
              <button
                className="mb-2 block w-full border-l-2 border-sky-400 bg-black/10 px-3 py-1 text-left text-xs leading-5"
                disabled={!onAction || !quote.available || quote.isDeleted}
                onClick={() => onAction?.("jump", m)}
              >
                <span className="line-clamp-3">
                  {quote.isDeleted
                    ? "原訊息已刪除"
                    : !quote.available
                      ? "無法顯示原訊息"
                      : quote.contentPreview ||
                        `${quote.attachmentCount} 個附件`}
                </span>
              </button>
            )}
            {!!m.attachments?.length && <Attachments files={m.attachments} />}
            <p className="whitespace-pre-wrap select-text">{m.content}</p>
          </>
        )}
      </div>
      {onAction && !m.isDeleted && (
        <Tooltip.Provider delayDuration={250} disableHoverableContent>
          <div className="flex gap-1 text-slate-500 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 [@media(hover:none)]:opacity-100">
            {buttons.map(
              ([action, label, Icon, visible]) =>
                visible && (
                  <Tooltip.Root key={action}>
                    <Tooltip.Trigger asChild>
                      <button
                        aria-label={label}
                        onClick={() => onAction(action, m)}
                        className="rounded p-1 hover:bg-slate-200 hover:text-slate-950"
                      >
                        <Icon className="size-4" />
                      </button>
                    </Tooltip.Trigger>
                    <Tooltip.Portal>
                      <Tooltip.Content
                        side="top"
                        sideOffset={5}
                        className="z-50 rounded-md bg-slate-950 px-2.5 py-1.5 text-xs text-white shadow-md"
                      >
                        {label}
                        <Tooltip.Arrow className="fill-slate-950" />
                      </Tooltip.Content>
                    </Tooltip.Portal>
                  </Tooltip.Root>
                ),
            )}
          </div>
        </Tooltip.Provider>
      )}
    </article>
  );
}
