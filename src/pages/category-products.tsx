import { StatusTabs, type Counts } from "@/components/status-count";
import { missingImage, MediaVideo } from "@/components/media-fallback";
import { ProductGallery } from "@/components/product-gallery";
import { SortHead, type Sort } from "@/components/sort-head";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { categoryQuery } from "@/lib/categories";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorPanel, Loading } from "@/components/feedback";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";

type Status = "active" | "inactive";
type Variant = {
  id: string;
  name: string | null;
  sku: string | null;
  price: number;
  availableStock: number;
  status: Status;
  images?: string[] | null;
};
export type Product = {
  id: string;
  name: string;
  images: string[] | null;
  description: string;
  price: number | null;
  availableStock: number;
  status: Status;
  variants: Variant[];
  advertisement?: { video_url: string } | null;
  sellerId: string;
  seller?: { name: string | null } | null;
};
type Page = {
  counts?: Counts;
  products: Product[];
  total: number;
  totalPages: number;
};
const currency = new Intl.NumberFormat("zh-TW", {
  style: "currency",
  currency: "TWD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
function sellerName(product: Product) {
  return product.seller?.name?.trim() || "未設定名稱";
}

function badge(status: Status) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-medium ${status === "active" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
    >
      {status === "active" ? "上架" : "下架"}
    </span>
  );
}
function productPhotos(p: Product) {
  return [
    ...new Set(
      [
        ...(p.images ?? []),
        ...p.variants.flatMap((v) => v.images ?? []),
      ].filter((s): s is string => !!s && /^https?:\/\//i.test(s)),
    ),
  ];
}

function useProductPhotos(p: Product) {
  const [failed, setFailed] = useState<string[]>([]);
  const images = productPhotos(p).filter((url) => !failed.includes(url));
  return { images, fail: (url: string) => setFailed((prev) => [...prev, url]) };
}

function ProductThumbnail({ product }: { product: Product }) {
  const {
    images: [src],
    fail,
  } = useProductPhotos(product);
  return src ? (
    <img
      key={src}
      className="size-12 shrink-0 rounded-lg border object-cover"
      alt=""
      loading="lazy"
      src={src}
      referrerPolicy="no-referrer"
      onError={() => fail(src)}
    />
  ) : (
    <img
      src={missingImage}
      alt="無商品圖片"
      aria-label="無商品圖片"
      className="size-12 shrink-0 rounded-lg border object-contain"
    />
  );
}

export function ProductDetails({
  product: p,
  close,
}: {
  product: Product;
  close: () => void;
}) {
  const { images, fail } = useProductPhotos(p);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl">
        <DialogTitle className="break-all pr-8">{p.name}</DialogTitle>
        <DialogDescription className="break-all">
          商品 ID　{p.id}
          <br />
          {p.seller && (
            <>
              賣家：{sellerName(p)}
              <br />
            </>
          )}
          賣家 ID　{p.sellerId}
        </DialogDescription>
        {images.length ? (
          <ProductGallery images={images} fail={fail} />
        ) : (
          <img
            src={missingImage}
            alt="無商品圖片"
            className="size-24 rounded-lg border object-contain"
          />
        )}
        {p.advertisement?.video_url && (
          <MediaVideo
            key={p.advertisement.video_url}
            src={p.advertisement.video_url}
          />
        )}
        <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
          {p.description}
        </p>
        <Table aria-label="商品規格">
          <TableHeader>
            <TableRow>
              <TableHead>規格 / SKU</TableHead>
              <TableHead>狀態</TableHead>
              <TableHead className="text-right">售價</TableHead>
              <TableHead className="text-right">可售庫存</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {p.variants.map((v) => (
              <TableRow key={v.id}>
                <TableCell className="max-w-52 whitespace-normal break-all">
                  {v.name || "預設規格"}
                  <div className="text-xs text-slate-500">{v.sku}</div>
                </TableCell>
                <TableCell>{badge(v.status)}</TableCell>
                <TableCell className="text-right">
                  {currency.format(v.price)}
                </TableCell>
                <TableCell className="text-right">{v.availableStock}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DialogContent>
    </Dialog>
  );
}

export function CategoryProductsPage() {
  const { categoryId } = useParams();
  const [params, setParams] = useSearchParams();
  const [selected, select] = useState<Product>();
  const categories = useQuery(categoryQuery);
  const category = categories.data?.find((c) => c.id === categoryId);
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  const search = params.get("search")?.trim() || "";
  const filter = params.get("status");
  const status = filter === "active" || filter === "inactive" ? filter : "";
  const key = params.get("sortBy");
  const sort: Sort | undefined =
    key && ["name", "status", "price", "availableStock"].includes(key)
      ? { key, direction: params.get("direction") === "asc" ? "asc" : "desc" }
      : undefined;
  function setSort(next?: Sort) {
    navigate(1, search, status, next ?? null);
  }
  function navigate(
    nextPage: number,
    term = search,
    state: string = status,
    order: Sort | null | undefined = sort,
  ) {
    const next = new URLSearchParams();
    if (term) next.set("search", term);
    if (state) next.set("status", state);
    if (nextPage > 1) next.set("page", String(nextPage));
    if (order) {
      next.set("sortBy", order.key);
      next.set("direction", order.direction);
    }
    setParams(next);
  }
  const list = useQuery({
    queryKey: ["category-products", categoryId, page, search, status, sort],
    enabled: !!category,
    staleTime: 0,
    queryFn: ({ signal }) => {
      const q = new URLSearchParams({
        categoryId: category!.id,
        page: String(page),
        limit: "20",
      });
      if (sort) {
        q.set("sortBy", sort.key);
        q.set("direction", sort.direction);
      }
      if (search) q.set("search", search);
      if (status) q.set("status", status);
      return api.request<Page>("/api/admin/product/list?" + q, { signal });
    },
  });
  const data = list.data;
  const back = (
    <Link
      to="/categories"
      className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-sky-700"
    >
      <ArrowLeft className="size-4" />
      返回商品分類
    </Link>
  );
  if (categories.isPending) return <Loading />;
  if (categories.error)
    return (
      <>
        {back}
        <ErrorPanel
          error={categories.error}
          onRetry={() => categories.refetch()}
        />
      </>
    );
  if (!category)
    return (
      <div className="space-y-5">
        {back}
        <p role="alert">此分類不存在或已被刪除。</p>
      </div>
    );
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {back}
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="break-all text-2xl font-semibold">{category.name}</h1>
        <span className="rounded-full bg-slate-200 px-3 py-1 text-sm text-slate-700">
          共 {category.productCount} 件商品
        </span>
      </header>
      <section className="overflow-hidden rounded-2xl border bg-white shadow-sm">
        <form
          className="flex flex-wrap items-center gap-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(
              1,
              String(new FormData(e.currentTarget).get("term") ?? "").trim(),
            );
          }}
        >
          <Input
            key={search}
            name="term"
            defaultValue={search}
            type="search"
            placeholder="搜尋商品名稱或描述"
            aria-label="搜尋商品"
            className="h-9 min-w-40 flex-1"
          />
          <Button type="submit" size="lg">
            <Search />
            搜尋
          </Button>
          {(search || status || page > 1) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => navigate(1, "", "")}
            >
              清除篩選
            </Button>
          )}
        </form>
        <div className="px-4 pb-4">
          <StatusTabs
            label="商品狀態"
            tabs={{ all: "全部狀態", active: "上架", inactive: "下架" }}
            counts={data?.counts}
            active={status || "all"}
            onChange={(key) => navigate(1, search, key === "all" ? "" : key)}
          />
        </div>
        {list.isPending ? (
          <Loading label="載入商品" />
        ) : list.error ? (
          <ErrorPanel error={list.error} onRetry={() => list.refetch()} />
        ) : (
          data && (
            <>
              <Table aria-label="分類商品">
                <TableHeader className="border-t bg-slate-50">
                  <TableRow>
                    <SortHead
                      className="pl-4"
                      column="name"
                      sort={sort}
                      onSort={setSort}
                    >
                      商品名稱
                    </SortHead>
                    <SortHead column="status" sort={sort} onSort={setSort}>
                      狀態
                    </SortHead>
                    <SortHead
                      className="text-right"
                      column="price"
                      sort={sort}
                      onSort={setSort}
                    >
                      售價
                    </SortHead>
                    <SortHead
                      className="text-right"
                      column="availableStock"
                      sort={sort}
                      onSort={setSort}
                    >
                      可售庫存
                    </SortHead>
                    <TableHead className="pr-4 text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.products.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="pl-4">
                        <button
                          className="flex max-w-md items-center gap-3 text-left font-medium hover:text-sky-700"
                          onClick={() => select(p)}
                        >
                          <ProductThumbnail product={p} />
                          <span className="min-w-32 whitespace-normal break-all">
                            {p.name}
                            <span className="block pt-1 text-xs font-normal text-slate-500">
                              賣家：{sellerName(p)}
                            </span>
                            <span className="block pt-1 text-xs font-normal text-slate-500">
                              {p.variants.length} 種規格
                            </span>
                          </span>
                        </button>
                      </TableCell>
                      <TableCell>{badge(p.status)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {p.price === null ? "—" : currency.format(p.price)}
                        {p.variants.some((v) => v.price !== p.price) && " 起"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {p.availableStock}
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <Button variant="outline" onClick={() => select(p)}>
                          查看詳情
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {!data.products.length && (
                <p className="p-12 text-center text-sm text-slate-500">
                  {page > 1
                    ? "此頁已無商品"
                    : search || status
                      ? "找不到符合條件的商品"
                      : "此分類尚無商品"}
                </p>
              )}
              <footer className="flex flex-wrap items-center justify-end gap-3 border-t p-4 text-sm text-slate-600">
                <span className="mr-auto">{data.total} 件商品</span>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="上一頁"
                  disabled={page === 1}
                  onClick={() => navigate(page - 1)}
                >
                  <ChevronLeft />
                </Button>
                {page} / {Math.max(1, data.totalPages)}
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="下一頁"
                  disabled={page >= data.totalPages}
                  onClick={() => navigate(page + 1)}
                >
                  <ChevronRight />
                </Button>
              </footer>
            </>
          )
        )}
      </section>
      {selected && (
        <ProductDetails product={selected} close={() => select(undefined)} />
      )}
    </div>
  );
}
