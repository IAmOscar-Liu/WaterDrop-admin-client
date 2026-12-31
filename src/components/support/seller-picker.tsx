import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { SquarePen } from "lucide-react";
import { ErrorPanel, Loading } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { sellerRoot, type Conversation } from "@/lib/support";

type Seller = Conversation["user"];
type Results = { sellers: Seller[]; hasMore: boolean };

export function SellerPicker({ onSelect }: { onSelect: (seller: Seller) => void }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 250);
    return () => clearTimeout(timer);
  }, [input]);
  const results = useInfiniteQuery({
    queryKey: ["support-recipients", search],
    enabled: open,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ search, page: String(pageParam) });
      return api.request<Results>(sellerRoot + "/sellers?" + query, { signal });
    },
    getNextPageParam: (page, pages) => page.hasMore ? pages.length + 1 : undefined,
    staleTime: 0,
    gcTime: 0,
  });
  const sellers = results.data?.pages.flatMap((page) => page.sellers) ?? [];
  function toggle(value: boolean) {
    setOpen(value);
    if (!value) {
      setInput("");
      setSearch("");
    }
  }
  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <Button className="w-full"><SquarePen />發起對話</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="font-semibold">選擇賣家</DialogTitle>
        <DialogDescription>可聯絡尚未傳訊的賣家。已有對話會直接開啟。</DialogDescription>
        <input
          className="w-full rounded-lg border px-3 py-2"
          type="search"
          aria-label="搜尋賣家店名或信箱"
          placeholder="搜尋賣家店名或信箱"
          maxLength={254}
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
        <div className="max-h-[50dvh] min-w-0 overflow-y-auto">
          {search !== input.trim() || results.isPending ? <Loading /> : results.error ? (
            <ErrorPanel error={results.error} onRetry={() => results.refetch()} />
          ) : !sellers.length ? (
            <p className="py-4 text-center text-slate-500">找不到符合的賣家</p>
          ) : sellers.map((seller) => (
            <button
              type="button"
              key={seller.id}
              className="block w-full rounded-lg p-3 text-left hover:bg-slate-100"
              onClick={() => {
                toggle(false);
                onSelect(seller);
              }}
            >
              <strong className="block truncate">{seller.name || seller.email}</strong>
              <span className="block truncate text-xs text-slate-500">
                {seller.name ? seller.email : seller.id}
              </span>
            </button>
          ))}
          {search === input.trim() && results.hasNextPage && (
            <Button variant="outline" className="w-full" disabled={results.isFetching}
              onClick={() => results.fetchNextPage()}>
              載入更多賣家
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
