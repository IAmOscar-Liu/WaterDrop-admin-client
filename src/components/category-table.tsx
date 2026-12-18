import { useState } from "react";
import { SortHead, type Sort } from "@/components/sort-head";
import { Tooltip } from "radix-ui";
import { Link, useNavigate } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Category } from "./category-board";

const actions = [
  {
    mode: "rename",
    label: "編輯名稱",
    Icon: Pencil,
    className: "border-slate-300 hover:bg-slate-50",
  },
  {
    mode: "delete",
    label: "刪除分類",
    Icon: Trash2,
    className: "border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700",
  },
] as const;

const timestamp = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function CategoryTable({
  rows,
  disabled,
  edit,
}: {
  rows: Category[];
  disabled: boolean;
  edit: (mode: "rename" | "delete", item: Category) => void;
}) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<Sort>();
  const ordered = sort
    ? [...rows].sort((a, b) => {
        const delta =
          sort.key === "name"
            ? a.name.localeCompare(b.name, "zh-TW", { numeric: true })
            : sort.key === "createdAt"
              ? Date.parse(a.createdAt) - Date.parse(b.createdAt)
              : sort.key === "priority"
                ? (a.priority ?? Infinity) - (b.priority ?? Infinity)
                : a.productCount - b.productCount;
        return sort.direction === "asc" ? delta : -delta;
      })
    : rows;
  return (
    <section
      aria-labelledby="category-details"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <header className="px-5 py-4">
        <h2 id="category-details" className="font-semibold text-slate-900">
          分類明細
        </h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          商品數包含上架與下架商品，不含已刪除商品。建立時間為台灣時間。
        </p>
      </header>
      <Tooltip.Provider delayDuration={250}>
        <Table
          aria-label="分類明細"
          className="min-w-[52rem] table-fixed text-center [&_th]:text-center [&_tr>:first-child]:pl-5 [&_tr>:last-child]:pr-5"
        >
          <colgroup>
            <col className="w-[calc(12.5%+2.625rem)]" />
            <col span={3} />
            <col className="w-[calc(12.5%+2.625rem)]" />
          </colgroup>
          <TableHeader className="border-t bg-slate-50">
            <TableRow>
              <SortHead
                className="[&_button]:flex [&_button]:w-[4.25rem] [&_button]:justify-center"
                column="priority"
                sort={sort}
                onSort={setSort}
              >
                排序
              </SortHead>
              <SortHead column="name" sort={sort} onSort={setSort}>
                分類名稱
              </SortHead>
              <SortHead column="productCount" sort={sort} onSort={setSort}>
                商品數
              </SortHead>
              <SortHead column="createdAt" sort={sort} onSort={setSort}>
                建立時間
              </SortHead>
              <TableHead>
                <span className="ml-auto block w-[4.25rem]">操作</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ordered.map((item) => (
              <TableRow
                key={item.id}
                className="cursor-pointer hover:bg-sky-50/60"
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    !(event.target instanceof Element) ||
                    event.target.closest("a, button") ||
                    !event.currentTarget.contains(event.target)
                  )
                    return;
                  navigate(`/categories/${item.id}/products`);
                }}
              >
                <TableCell className="tabular-nums text-slate-600">
                  <span className="block w-[4.25rem]">
                    {item.priority ?? "—"}
                  </span>
                </TableCell>
                <TableCell className="whitespace-normal break-all font-medium">
                  <Link
                    className="hover:text-sky-700 hover:underline"
                    to={`/categories/${item.id}/products`}
                  >
                    {item.name}
                  </Link>
                </TableCell>
                <TableCell className="tabular-nums">
                  <Link
                    className="inline-flex min-w-9 justify-center rounded-lg bg-sky-50 px-2 py-1 font-medium text-sky-800 underline underline-offset-2 hover:bg-sky-100"
                    aria-label={`查看${item.name}的 ${item.productCount} 件商品`}
                    to={`/categories/${item.id}/products`}
                  >
                    {item.productCount.toLocaleString("zh-TW")}
                  </Link>
                </TableCell>
                <TableCell className="text-slate-600 tabular-nums">
                  <time dateTime={item.createdAt}>
                    {timestamp.format(new Date(item.createdAt))}
                  </time>
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    {actions.map(({ mode, label, Icon, className }) => (
                      <Tooltip.Root key={mode}>
                        <Tooltip.Trigger asChild>
                          <Button
                            variant="outline"
                            size="icon"
                            className={className}
                            disabled={disabled}
                            aria-label={`${label}：${item.name}`}
                            onClick={() => edit(mode, item)}
                          >
                            <Icon />
                          </Button>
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
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-8 text-center text-slate-500"
                >
                  尚無分類資料
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Tooltip.Provider>
    </section>
  );
}
