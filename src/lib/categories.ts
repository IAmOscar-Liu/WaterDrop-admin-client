import { queryOptions } from "@tanstack/react-query";
import type { Category } from "@/components/category-board";
import { api } from "./api";

export const categoryKey = ["product-categories"];
export const categoryQuery = queryOptions({
  queryKey: categoryKey,
  queryFn: ({ signal }) =>
    api.request<Category[]>("/api/admin/product/categories/management", {
      signal,
    }),
  staleTime: 0,
});
