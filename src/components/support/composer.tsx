import { useEffect, useRef, useState } from "react";
import { Camera, Paperclip, SendHorizontal, Video, X } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { ApiError, errorMessage } from "@/lib/api";
import { checkFiles, mutate, preview, send, type Message } from "@/lib/support";
import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/feedback";

export type Target = { mode: "reply" | "edit"; message: Message };
export function Composer({
  base,
  id,
  target,
  clear,
  done,
}: {
  base?: string;
  id: string;
  target?: Target;
  clear: () => void;
  done: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [edit, setEdit] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const clientId = useRef("");
  const editing = target?.mode === "edit";
  const text = editing ? edit : draft;
  useEffect(() => {
    clientId.current = "";
    if (target?.mode === "edit") setEdit(target.message.content ?? "");
    if (target) input.current?.focus();
  }, [target]);
  const submit = useMutation({
    mutationFn: async () => {
      if (editing) return mutate(id, target.message, text.trim(), base);
      clientId.current ||= crypto.randomUUID();
      return send(id, {
        content: text.trim(),
        files,
        clientMessageId: clientId.current,
        replyToMessageId: target?.message.id,
      }, base);
    },
    onSuccess: () => {
      if (!editing) {
        setDraft("");
        setFiles([]);
        clientId.current = "";
      }
      setProblem("");
      clear();
      done();
    },
    onError: (e) =>
      setProblem(
        e instanceof ApiError && e.status === 409
          ? "訊息已有變更，請重新選取。"
          : errorMessage(e),
      ),
  });
  const busy = submit.isPending;
  function add(batch: File[]) {
    if (editing || busy || !batch.length) return;
    const next = [...files, ...batch];
    const issue = checkFiles(next);
    setProblem(issue || "");
    if (!issue) {
      setFiles(next);
      clientId.current = "";
    }
  }
  const disabled =
    busy ||
    (!text.trim() &&
      !(editing ? target.message.attachments?.length : files.length));
  return (
    <form
      className="shrink-0 space-y-2 border-t bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) {
          setProblem("");
          submit.mutate();
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        add(Array.from(e.dataTransfer.files));
      }}
    >
      {problem && (
        <Feedback error message={problem} onDismiss={() => setProblem("")} />
      )}
      {target && (
        <div className="flex items-center gap-2 rounded-lg border-l-2 border-sky-500 bg-slate-50 p-2 text-sm">
          <span className="truncate">
            {editing ? "編輯訊息（附件保留不變）" : "回覆"} ·{" "}
            {preview(target.message)}
          </span>
          <button
            type="button"
            disabled={busy}
            aria-label="取消操作"
            className="ml-auto"
            onClick={() => {
              clear();
              setProblem("");
            }}
          >
            <X className="size-4" />
          </button>
        </div>
      )}
      {!editing && files.length > 0 && (
        <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
          {files.map((f, i) => (
            <button
              className="flex max-w-48 items-center gap-1 rounded-lg bg-slate-100 p-2 text-xs"
              key={i}
              disabled={busy}
              type="button"
              onClick={() => {
                setFiles(files.filter((_, j) => j !== i));
                clientId.current = "";
              }}
            >
              <span className="truncate">{f.name}</span>
              <X className="size-3 shrink-0" />
            </button>
          ))}
        </div>
      )}
      <textarea
        className="block w-full resize-none rounded-lg bg-slate-50 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sky-300"
        aria-label="輸入訊息"
        placeholder="輸入訊息，Shift + Enter 換行"
        rows={2}
        maxLength={10000}
        readOnly={busy}
        ref={input}
        value={text}
        onChange={(e) => {
          clientId.current = "";
          (editing ? setEdit : setDraft)(e.target.value);
        }}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault();
            add(Array.from(e.clipboardData.files));
          }
        }}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            e.keyCode !== 229
          ) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className="flex items-center gap-2">
        {!editing &&
          (
            [
              [
                "選擇附件",
                Paperclip,
                "image/*,video/*,.pdf,.txt,.xls,.xlsx,.doc,.docx",
              ],
              ["拍照", Camera, "image/*"],
              ["錄影", Video, "video/*"],
            ] as const
          ).map(([title, Icon, accept], i) => (
            <label
              key={title}
              title={title}
              className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 focus-within:ring-2"
            >
              <Icon className="size-5" />
              <input
                aria-label={title}
                type="file"
                multiple={!i}
                capture={i ? "environment" : undefined}
                accept={accept}
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  add(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </label>
          ))}
        {!editing && (
          <span className="hidden text-xs text-slate-500 xl:block">
            最多 20 個附件，共 50 MB
          </span>
        )}
        <Button
          className="ml-auto"
          disabled={disabled}
          type="submit"
          onMouseDown={(event) => {
            if (document.activeElement === input.current) event.preventDefault();
          }}
        >
          <SendHorizontal />
          {busy
            ? "傳送中…"
            : editing
              ? "儲存修改"
              : submit.isError
                ? "重試"
                : "傳送"}
        </Button>
      </div>
    </form>
  );
}
