import { categoryQuery, categoryKey as key } from "@/lib/categories";
import { CategoryTable } from "@/components/category-table";
import { useState } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import { CategoryBoard, type Category } from "@/components/category-board";
import { useBeforeUnload, useBlocker } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import { api, ApiError, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorPanel, Feedback, Loading } from "@/components/feedback";

type Draft = { original: Category[]; rows: Category[] };
type Editor =
  | { mode: "create" | "restore" }
  | { mode: "rename" | "delete"; item: Category };
const titles = {
  create: "新增分類",
  rename: "重新命名",
  delete: "刪除分類",
  restore: "恢復分類",
};
const path = "/api/admin/product/categories";

const ids = (rows: Category[]) => rows.map((row) => row.id);

export function CategoriesPage() {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft>();
  const [editor, setEditor] = useState<Editor>();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const [feedback, setFeedback] = useState<{
    message: string;
    error?: boolean;
  }>();
  const [conflict, setConflict] = useState(false);
  const query = useQuery({
    ...categoryQuery,
    refetchOnWindowFocus: !draft && !editor,
  });
  const rows = draft?.rows ?? query.data ?? [];
  const blocker = useBlocker(!!draft);
  useBeforeUnload((event) => {
    if (draft) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  const save = useMutation({
    mutationFn: (order: Draft) =>
      api.request<Category[]>(path + "/reorder", {
        method: "PUT",
        body: JSON.stringify({
          orderedIds: ids(order.rows),
          expectedOrder: ids(order.original),
        }),
      }),
    onMutate: async () => {
      await client.cancelQueries({ queryKey: key });
    },
    onSuccess: (data) => {
      client.setQueryData(key, data);
      setDraft(undefined);
      setFeedback({ message: "已儲存分類排序。" });
    },
    onError: (e) => {
      const stale = e instanceof ApiError && e.status === 409;
      setConflict(stale);
      setFeedback({
        error: true,
        message: stale
          ? "分類清單已變更。請重新載入，再調整排序。"
          : errorMessage(e) + " 排序草稿已保留。",
      });
    },
  });
  const change = useMutation({
    mutationFn: async (edit: Editor) => {
      if (edit.mode === "delete")
        return api.request(path + "/" + edit.item.id, { method: "DELETE" });
      if (edit.mode === "rename")
        return api.request(path + "/" + edit.item.id, {
          method: "PUT",
          body: JSON.stringify({ name: name.trim() }),
        });
      return api.request(path + "/create", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          restoreDeleted: edit.mode === "restore",
        }),
      });
    },
    onSuccess: async (_, edit) => {
      setEditor(undefined);
      setFeedback({
        message:
          edit.mode === "delete"
            ? "已刪除分類，原有商品與關聯已保留。"
            : edit.mode === "rename"
              ? "已更新分類名稱。"
              : edit.mode === "restore"
                ? "已恢復分類及原有商品關聯。"
                : "已新增分類。",
      });
      await client.invalidateQueries({ queryKey: key });
    },
    onError: (e, edit) => {
      if (e instanceof ApiError && e.status === 409) {
        if (edit.mode === "create" && e.code === "CATEGORY_RESTORE_REQUIRED") {
          setEditor({ mode: "restore" });
          return;
        }
        setProblem("此名稱已由其他分類使用，包含已刪除的分類。");
        return;
      }
      setProblem(errorMessage(e));
    },
  });
  const busy = save.isPending || change.isPending;
  function open(edit: Editor) {
    setProblem("");
    setFeedback(undefined);
    setEditor(edit);
    setName("item" in edit ? edit.item.name : "");
  }
  function move(from: number, to: number) {
    if (
      busy ||
      conflict ||
      from < 0 ||
      to < 0 ||
      to >= rows.length ||
      from === to
    )
      return;
    const original = draft?.original ?? rows;
    const next = arrayMove(rows, from, to);
    setFeedback(undefined);
    setDraft(
      next.every((row, i) => row.id === original[i].id)
        ? undefined
        : { original, rows: next },
    );
  }
  function cancel() {
    setDraft(undefined);
    setFeedback(undefined);
    setConflict(false);
    void query.refetch();
  }
  const duplicate = rows.some(
    (row) =>
      row.id !== (editor?.mode === "rename" ? editor.item.id : undefined) &&
      row.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const naming = editor?.mode === "rename" || editor?.mode === "create";
  const invalid =
    naming &&
    (!name.trim() ||
      duplicate ||
      (editor.mode === "rename" && name.trim() === editor.item.name));
  if (query.isPending) return <Loading label="載入商品分類" />;
  if (query.isError && !draft)
    return <ErrorPanel error={query.error} onRetry={() => query.refetch()} />;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-semibold text-slate-900">
            商品分類
            <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-sm text-slate-600">
              {rows.length}
            </span>
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            App
            會先顯示「全部」，再依下方順序顯示分類。拖曳分類即可排序，點選「⋯」可指定位置或管理分類。
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="重新整理"
            disabled={busy || !!draft || query.isFetching}
            onClick={() => query.refetch()}
          >
            <RefreshCw />
          </Button>
          <Button
            disabled={busy || !!draft}
            onClick={() => open({ mode: "create" })}
          >
            <Plus />
            新增分類
          </Button>
        </div>
      </header>
      {feedback && (
        <Feedback
          {...feedback}
          onDismiss={conflict ? undefined : () => setFeedback(undefined)}
        />
      )}
      <CategoryBoard
        rows={rows}
        original={draft?.original}
        locked={busy || conflict}
        move={move}
        edit={(mode, item) => open({ mode, item })}
      />
      {draft && (
        <div className="sticky bottom-3 flex flex-wrap items-center justify-end gap-3 rounded-xl border bg-white p-4 shadow-lg">
          <p
            role="status"
            className="mr-auto text-sm font-medium text-slate-700"
          >
            {conflict ? "分類已變更，重新載入將捨棄草稿。" : "排序尚未儲存"}
          </p>
          <Button variant="outline" disabled={busy} onClick={cancel}>
            {conflict ? "重新載入" : "取消變更"}
          </Button>
          {!conflict && (
            <Button disabled={busy} onClick={() => save.mutate(draft)}>
              {save.isPending ? "儲存中…" : "儲存排序"}
            </Button>
          )}
        </div>
      )}
      <CategoryTable
        rows={
          draft
            ? rows.map((row, index) => ({ ...row, priority: index + 1 }))
            : rows
        }
        disabled={busy || !!draft}
        edit={(mode, item) => open({ mode, item })}
      />
      <Dialog
        open={!!editor}
        onOpenChange={(v) => {
          if (!v && !busy) setEditor(undefined);
        }}
      >
        {editor && (
          <DialogContent>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!invalid && !busy) {
                  setProblem("");
                  change.mutate(editor);
                }
              }}
            >
              <DialogHeader>
                <DialogTitle>{titles[editor.mode]}</DialogTitle>
                <DialogDescription className="break-all">
                  {editor.mode === "delete"
                    ? `確定刪除「${name}」？分類會從清單隱藏，商品與關聯將保留。`
                    : editor.mode === "restore"
                      ? `「${name.trim()}」曾被刪除。是否恢復原有商品關聯，並將分類放到最後？`
                      : editor.mode === "rename"
                        ? "重新命名不會改變排序或商品關聯。"
                        : "新分類會放在清單最後。"}
                </DialogDescription>
              </DialogHeader>
              {naming && (
                <label className="block text-sm font-medium">
                  分類名稱
                  <Input
                    autoFocus
                    className="mt-2"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setProblem("");
                    }}
                  />
                </label>
              )}
              {naming && duplicate && (
                <Feedback error message="此分類名稱已存在。" />
              )}
              {problem && <Feedback error message={problem} />}
              <DialogFooter>
                <Button
                  type="button"
                  disabled={busy}
                  variant="outline"
                  onClick={() => setEditor(undefined)}
                >
                  取消
                </Button>
                <Button
                  type="submit"
                  variant={editor.mode === "delete" ? "destructive" : "default"}
                  disabled={busy || invalid}
                >
                  {busy ? "處理中…" : "確認" + titles[editor.mode]}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
      <Dialog
        open={blocker.state === "blocked"}
        onOpenChange={(v) => {
          if (!v) blocker.reset?.();
        }}
      >
        <DialogContent>
          <DialogTitle>捨棄排序變更？</DialogTitle>
          <DialogDescription>
            離開後，尚未儲存的排序將會消失。
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={() => blocker.reset?.()}>
              繼續編輯
            </Button>
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>
              捨棄並離開
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
