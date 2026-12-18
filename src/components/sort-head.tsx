import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { TableHead } from "@/components/ui/table";

export type Sort = { key: string; direction: "asc" | "desc" };
export function SortHead({
  column,
  sort,
  onSort,
  children,
  className,
}: {
  column: string;
  sort?: Sort;
  onSort: (next?: Sort) => void;
  children: string;
  className?: string;
}) {
  const dir = sort?.key === column ? sort.direction : undefined;
  const Icon =
    dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <TableHead
      className={className}
      aria-sort={
        dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"
      }
    >
      <button
        type="button"
        className="inline-flex h-full cursor-pointer items-center gap-1 hover:text-sky-700"
        onClick={() =>
          onSort(
            dir === "desc"
              ? undefined
              : { key: column, direction: dir ? "desc" : "asc" },
          )
        }
      >
        {children}
        <Icon
          aria-hidden
          className={dir ? "size-4 text-sky-700" : "size-4 text-slate-400"}
        />
      </button>
    </TableHead>
  );
}
