import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";

type Changes = Record<string, string | number | undefined>;

export function useSellerView() {
  const [params, setParams] = useSearchParams();
  function update(changes: Changes, replace = false) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    if (next.toString() !== params.toString()) setParams(next, { replace, preventScrollReset: true });
  }
  function pagination(prefix: string, defaultSize: number) {
    const pageKey = prefix ? prefix + "Page" : "page";
    const sizeKey = prefix ? prefix + "Size" : "size";
    const page = Number(params.get(pageKey));
    const size = Number(params.get(sizeKey));
    return {
      page: Number.isSafeInteger(page) && page >= 1 && page <= 2147483647 ? page : 1,
      size: [10, 20, 30, 50, 100].includes(size) ? size : defaultSize,
      onPage: (n: number) => update({ [pageKey]: n }),
      onResize: (n: number) => update({ [sizeKey]: n, [pageKey]: 1 }),
      clamp: (n: number) => update({ [pageKey]: n }, true),
    };
  }
  // Carry the applied list filters through a profile and its return link.
  function listLink(path: string) {
    const list = new URLSearchParams();
    for (const key of ["page", "size", "search", "status"]) {
      const value = params.get(key);
      if (value) list.set(key, value);
    }
    return path + (list.size ? "?" + list : "");
  }
  return { params, update, pagination, listLink };
}

export function useClampPage(pager: { page: number; clamp: (n: number) => void }, total?: number) {
  useEffect(() => {
    if (total !== undefined && pager.page > Math.max(1, total)) pager.clamp(Math.max(1, total));
  }, [pager, total]);
}
