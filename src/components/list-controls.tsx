import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RefreshButton({ queries, disabled = false }: {
  queries: { isFetching: boolean; refetch: () => Promise<unknown> }[];
  disabled?: boolean;
}) {
  const busy = queries.some(query => query.isFetching);
  return (
    <Button type="button" variant="outline" disabled={disabled || busy}
      onClick={() => queries.forEach(query => void query.refetch())}>
      <RefreshCw className={busy ? "animate-spin" : ""} />
      重新整理
    </Button>
  );
}

export function Pagination({ total, page, size, onPage, onSize, onResize, unit = "筆" }: {
  total: number;
  page: number;
  size: number;
  onPage: (value: number) => void;
  unit?: string;
} & (
  | { onSize: (value: number) => void; onResize?: never }
  | { onResize: (value: number) => void; onSize?: never }
)) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <footer className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-4 text-sm text-slate-600">
      <span className="mr-auto">共 {total} {unit}</span>
      <div className="flex items-center gap-2">
        每頁
        <Select value={String(size)} onValueChange={value => {
            // URL-backed views must change size and reset the page in a single navigation.
            if (onResize) onResize(Number(value));
            else { onSize(Number(value)); onPage(1); }
          }}>
          <SelectTrigger aria-label="每頁筆數" className="w-24 bg-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {[10, 20, 30, 50, 100].map(n => (
              <SelectItem key={n} value={String(n)}>{n} 筆</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" disabled={page <= 1}
          onClick={() => onPage(Math.min(page - 1, pages))}>上一頁</Button>
        <span className="tabular-nums">{page} / {pages}</span>
        <Button type="button" variant="outline" disabled={page >= pages}
          onClick={() => onPage(page + 1)}>下一頁</Button>
      </div>
      <PageJump key={page + "-" + size} pages={total ? pages : 0} onPage={onPage} />
    </footer>
  );
}

function PageJump({ pages, onPage }: { pages: number; onPage: (page: number) => void }) {
  const [value, setValue] = useState("");
  const target = Number(value);
  const valid = Number.isInteger(target) && target >= 1 && target <= pages;
  return (
    <form className="flex items-center gap-2" onSubmit={e => {
      e.preventDefault();
      if (valid) onPage(target);
    }}>
      <input type="number" aria-label="前往頁碼" placeholder="頁碼"
        value={value} onChange={e => setValue(e.target.value)}
        className="h-9 w-20 rounded-lg border bg-white px-2" min={1} max={pages} required />
      <Button variant="outline" type="submit" disabled={!valid}>前往</Button>
    </form>
  );
}
