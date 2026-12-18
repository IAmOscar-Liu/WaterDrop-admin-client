import { useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  SortableContext,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowLeft,
  ArrowRight,
  Ellipsis,
  GripVertical,
  Pencil,
  Tags,
  Trash2,
} from "lucide-react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type Category = {
  id: string;
  name: string;
  priority: number | null;
  createdAt: string;
  productCount: number;
};
type BoardProps = {
  rows: Category[];
  original?: Category[];
  locked: boolean;
  move: (from: number, to: number) => void;
  edit: (mode: "rename" | "delete", item: Category) => void;
};

function CategoryChip({
  rows,
  index,
  original,
  locked,
  move,
  edit,
}: BoardProps & { index: number }) {
  const item = rows[index];
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState("");
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
    isSorting,
  } = useSortable({
    id: item.id,
    disabled: locked || rows.length < 2,
    animateLayoutChanges: () => true,
    transition: { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" },
  });
  const changed = original && original[index]?.id !== item.id;
  function go(to: number) {
    setOpen(false);
    move(index, to);
  }
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex min-w-0 items-center rounded-full border pr-1 motion-reduce:!transition-none ${isDragging ? "z-10 border-sky-500 bg-sky-50 shadow-lg ring-2 ring-sky-200" : changed ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-white shadow-sm hover:border-sky-400"}`}
    >
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        type="button"
        aria-label={item.name + " 拖曳排序"}
        title={item.name}
        disabled={locked || rows.length < 2}
        className="flex min-w-0 flex-1 touch-none select-none items-center gap-1.5 rounded-full py-2 pl-2.5 text-sm font-medium text-slate-800 outline-none enabled:cursor-grab focus-visible:ring-2 focus-visible:ring-sky-500 active:cursor-grabbing"
      >
        <GripVertical className="size-4 shrink-0 text-slate-400" />
        <span
          className={`grid size-6 shrink-0 place-items-center rounded-full text-xs tabular-nums ${changed || isDragging ? "bg-sky-700 text-white" : "bg-slate-100 text-slate-600"}`}
        >
          {index + 1}
        </span>
        <span className="truncate">{item.name}</span>
      </button>
      <Popover.Root
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          setPosition(String(index + 1));
        }}
      >
        <Popover.Trigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="rounded-full"
            disabled={locked || isSorting}
            aria-label={item.name + " 選項"}
          >
            <Ellipsis />
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="end"
            sideOffset={6}
            collisionPadding={12}
            className="z-50 w-64 space-y-3 rounded-xl border bg-white p-4 shadow-xl"
            aria-label={item.name + " 選項"}
          >
            <p className="break-all text-sm font-semibold">{item.name}</p>
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                go(Number(position) - 1);
              }}
            >
              <label className="flex flex-1 items-center gap-2 whitespace-nowrap text-sm">
                移至第
                <Input
                  aria-label={item.name + " 排序"}
                  required
                  type="number"
                  min={1}
                  max={rows.length}
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  onFocus={(e) => e.target.select()}
                />
                位
              </label>
              <Button type="submit" disabled={Number(position) === index + 1}>
                移動
              </Button>
            </form>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                disabled={!index}
                onClick={() => go(index - 1)}
              >
                <ArrowLeft />
                往前
              </Button>
              <Button
                variant="outline"
                disabled={index === rows.length - 1}
                onClick={() => go(index + 1)}
              >
                往後
                <ArrowRight />
              </Button>
            </div>
            {original ? (
              <p className="text-xs text-slate-500">
                請先儲存或取消排序，再編輯分類。
              </p>
            ) : (
              <div className="flex justify-between border-t pt-3">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setOpen(false);
                    edit("rename", item);
                  }}
                >
                  <Pencil />
                  重新命名
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setOpen(false);
                    edit("delete", item);
                  }}
                >
                  <Trash2 />
                  刪除分類
                </Button>
              </div>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </li>
  );
}

export function CategoryBoard(props: BoardProps) {
  const { rows, move } = props;
  const label = (id: string | number) =>
    rows.find((row) => row.id === id)?.name;
  const location = (id: string | number) =>
    rows.findIndex((row) => row.id === id) + 1;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  return (
    <section
      aria-label="分類排序"
      className="min-h-64 rounded-2xl border border-slate-300 bg-white p-3 shadow-sm focus-within:border-sky-400 sm:p-5"
    >
      {!rows.length ? (
        <div className="space-y-3 py-16 text-center text-sm text-slate-500">
          <Tags className="mx-auto size-8" />
          尚無商品分類，請新增第一個分類。
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{
            announcements: {
              onDragStart: ({ active }) =>
                `已拿起「${label(active.id)}」，第 ${location(active.id)} 位。`,
              onDragOver: ({ over }) =>
                over ? `移至第 ${location(over.id)} 位。` : undefined,
              onDragEnd: ({ active, over }) =>
                over
                  ? `「${label(active.id)}」已放在第 ${location(over.id)} 位。`
                  : "已取消拖曳。",
              onDragCancel: () => "已取消拖曳。",
            },
            screenReaderInstructions: {
              draggable:
                "按空白鍵開始排序，使用方向鍵移動，再按空白鍵放下或按 Escape 取消。",
            },
          }}
          onDragEnd={({ active, over }) => {
            if (over && active.id !== over.id)
              move(
                rows.findIndex((r) => r.id === active.id),
                rows.findIndex((r) => r.id === over.id),
              );
          }}
        >
          <SortableContext items={rows} strategy={rectSortingStrategy}>
            <ol className="isolate grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] sm:gap-3">
              {rows.map((item, index) => (
                <CategoryChip key={item.id} {...props} index={index} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
    </section>
  );
}
