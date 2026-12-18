import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { CategoriesPage } from "@/pages/categories";
import { api, ApiError } from "@/lib/api";

const path = "/api/admin/product/categories";
const rows = ["Food", "飲料", "鞋子"].map((name, i) => ({
  id: String(i + 1),
  name,
  priority: i + 1,
  createdAt: "2026-12-18T17:30:00Z",
  productCount: i * 2,
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const button = (name: string) => screen.getByRole("button", { name });
async function setup() {
  const request = vi.spyOn(api, "request").mockResolvedValue(rows);
  const router = createMemoryRouter([
    { path: "/", element: <CategoriesPage /> },
    { path: "/elsewhere", element: <p>其他頁面</p> },
  ]);
  const user = userEvent.setup();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("table", { name: "分類明細" });
  return { request, user, router };
}
function measureChips() {
  screen.getAllByRole("listitem").forEach((chip, i) => {
    chip.getBoundingClientRect = () =>
      new DOMRect((i % 2) * 180, Math.floor(i / 2) * 56, 165, 44);
  });
}
describe("商品分類", () => {
  it("shows Taiwan dates, product totals and edit/delete buttons in chip order", async () => {
    const { user, request } = await setup();
    expect(request).toHaveBeenCalledWith(
      path + "/management",
      expect.anything(),
    );
    const table = within(screen.getByRole("table"));
    const first = within(table.getAllByRole("row")[1]);
    expect(first.getAllByRole("cell")[0]).toHaveTextContent("1");
    await user.click(button("排序"));
    await user.click(button("排序"));
    expect(table.getAllByRole("row")[1]).toHaveTextContent("3鞋子");
    await user.click(button("排序"));
    expect(first.getByText("Food")).toBeVisible();
    expect(first.getByText("0")).toBeVisible();
    expect(first.getByText(/2026.12.19.*01:30/)).toBeVisible();
    expect(table.getByText("4")).toBeVisible();
    for (const firstName of ["Food", "鞋子", "Food"]) {
      await user.click(button("商品數"));
      expect(table.getAllByRole("row")[1]).toHaveTextContent(firstName);
    }
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    await user.hover(button("編輯名稱：Food"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("編輯名稱");
    await user.click(button("編輯名稱：Food"));
    expect(screen.getByRole("textbox")).toHaveValue("Food");
    await user.click(button("取消"));
    await user.click(button("刪除分類：鞋子"));
    expect(screen.getByRole("dialog")).toHaveTextContent("鞋子");
    await user.click(button("取消"));
    await user.click(button("飲料 選項"));
    await user.click(button("往前"));
    expect(table.getAllByRole("row")[1]).toHaveTextContent("飲料");
    expect(button("編輯名稱：飲料")).toBeDisabled();
    expect(button("刪除分類：飲料")).toBeDisabled();
  });

  it("reorders chips with a pointer without auto-saving", async () => {
    const { user, request } = await setup();
    measureChips();
    const target = button("Food 拖曳排序");
    await user.pointer([
      { keys: "[MouseLeft>]", target, coords: { x: 20, y: 20 } },
      { target, coords: { x: 40, y: 20 } },
      { target, coords: { x: 200, y: 20 } },
      { keys: "[/MouseLeft]", target, coords: { x: 200, y: 20 } },
    ]);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("飲料");
    expect(button("儲存排序")).toBeEnabled();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("cancels keyboard dragging with Escape", async () => {
    const { user } = await setup();
    measureChips();
    const handle = button("飲料 拖曳排序");
    handle.focus();
    await user.keyboard("[Space]");
    await waitFor(() => expect(handle).toHaveAttribute("aria-pressed", "true"));
    await user.keyboard("[ArrowLeft][Escape]");
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Food");
    expect(screen.queryByText("儲存排序")).toBeNull();
  });
  it("moves a chip across lines by keyboard and retains the draft after a failed save", async () => {
    const { request, user } = await setup();
    measureChips();
    const handle = button("鞋子 拖曳排序");
    handle.focus();
    await user.keyboard("[Space]");
    await waitFor(() => expect(handle).toHaveAttribute("aria-pressed", "true"));
    await user.keyboard("[ArrowUp]");
    await user.keyboard("[Space]");
    await screen.findByText("儲存排序");
    request.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    await user.click(button("儲存排序"));
    await screen.findByText(/排序草稿已保留/);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("鞋子");
    expect(button("儲存排序")).toBeEnabled();
  });
  it("moves by position, cancels, then saves one full order with a concurrency check", async () => {
    const { request, user } = await setup();
    await user.click(button("鞋子 選項"));
    const input = screen.getByRole("spinbutton", { name: "鞋子 排序" });
    await user.clear(input);
    await user.type(input, "1{Enter}");
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("鞋子");
    expect(button("新增分類")).toBeDisabled();
    await user.click(button("取消變更"));
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Food");
    await user.click(button("飲料 選項"));
    await user.click(button("往前"));
    request.mockResolvedValueOnce([rows[1], rows[0], rows[2]]);
    await user.click(button("儲存排序"));
    await screen.findByText("已儲存分類排序。");
    expect(request).toHaveBeenCalledWith(path + "/reorder", {
      method: "PUT",
      body: JSON.stringify({
        orderedIds: ["2", "1", "3"],
        expectedOrder: ["1", "2", "3"],
      }),
    });
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("飲料");
  });
  it("keeps a stale draft until reload and blocks navigation", async () => {
    const { request, user, router } = await setup();
    await user.click(button("Food 選項"));
    await user.click(button("往後"));
    await router.navigate("/elsewhere");
    await user.click(await screen.findByText("繼續編輯"));
    request.mockRejectedValueOnce(new ApiError(409, "CATEGORY_ORDER_CHANGED"));
    await user.click(button("儲存排序"));
    await screen.findByText(/分類清單已變更/);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("飲料");
    await user.click(button("重新載入"));
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Food");
  });
  it("checks duplicate names and asks before restoring a deleted name", async () => {
    const { request, user } = await setup();
    await user.click(button("新增分類"));
    const input = screen.getByRole("textbox");
    await user.type(input, " fOOD ");
    expect(button("確認新增分類")).toBeDisabled();
    await user.clear(input);
    await user.type(input, " 茶 ");
    request.mockRejectedValueOnce(
      new ApiError(409, "CATEGORY_RESTORE_REQUIRED"),
    );
    await user.click(button("確認新增分類"));
    await screen.findByText("恢復分類");
    expect(request).toHaveBeenCalledWith(path + "/create", {
      method: "POST",
      body: JSON.stringify({ name: "茶", restoreDeleted: false }),
    });
    await user.click(button("確認恢復分類"));
    await screen.findByText("已恢復分類及原有商品關聯。");
    expect(request).toHaveBeenCalledWith(path + "/create", {
      method: "POST",
      body: JSON.stringify({ name: "茶", restoreDeleted: true }),
    });
  });
  it("renames by ID and requires delete confirmation", async () => {
    const { request, user } = await setup();
    await user.click(button("飲料 選項"));
    await user.click(button("重新命名"));
    await user.type(screen.getByRole("textbox"), "杯");
    await user.click(button("確認重新命名"));
    await screen.findByText("已更新分類名稱。");
    expect(request).toHaveBeenCalledWith(path + "/2", {
      method: "PUT",
      body: JSON.stringify({ name: "飲料杯" }),
    });
    await user.click(button("鞋子 選項"));
    await user.click(button("刪除分類"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("商品與關聯將保留");
    await user.click(
      within(dialog).getByRole("button", { name: "確認刪除分類" }),
    );
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(path + "/3", { method: "DELETE" }),
    );
  });
});

import { CategoryProductsPage } from "@/pages/category-products";

describe("分類商品", () => {
  function mount(path = "/categories") {
    const request = vi.spyOn(api, "request").mockImplementation(async (url) => {
      if (url.endsWith("/management")) return rows;
      const params = new URL(url, "http://localhost").searchParams;
      const product = {
        id: "p",
        name: params.get("page") === "2" ? "紅茶" : "綠茶",
        sellerId: "seller",
        seller: { name: params.get("page") === "2" ? null : "水滴茶行" },
        status: "inactive",
        price: 30,
        availableStock: 5,
        avatar: "http://localhost:5000/shop-logo.png",
        images: ["https://example.org/product.png"],
        variants: [
          {
            id: "v",
            sku: "TEA-30",
            images: ["https://example.org/variant.png"],
            name: "小杯",
            price: 30,
            status: "active",
            availableStock: 5,
          },
        ],
      };
      return {
        products: [product],
        total: 21,
        totalPages: 2,
        page: Number(params.get("page")),
        limit: 20,
      };
    });
    const router = createMemoryRouter(
      [
        { path: "/categories", element: <CategoriesPage /> },
        {
          path: "/categories/:categoryId/products",
          element: <CategoryProductsPage />,
        },
      ],
      { initialEntries: [path] },
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    return { request, user: userEvent.setup() };
  }
  it("opens the selected photo in place and returns to details on Escape", async () => {
    const { user } = mount("/categories/2/products");
    await user.click(await screen.findByText("查看詳情"));
    const thumb = button("商品圖片 2");
    await user.click(thumb);
    const viewer = within(
      await screen.findByRole("dialog", { name: "商品圖片預覽" }),
    );
    expect(viewer.getByRole("button", { name: "下一張" })).toBeDisabled();
    await user.click(viewer.getByRole("button", { name: "上一張" }));
    await waitFor(() =>
      expect(viewer.getByRole("button", { name: "上一張" })).toBeDisabled(),
    );
    expect(viewer.getByRole("button", { name: "放大" })).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(thumb).toHaveFocus());
    await user.click(thumb);
    await user.click(button("關閉圖片預覽"));
    await waitFor(() => expect(thumb).toHaveFocus());
    expect(screen.getByText("TEA-30")).toBeVisible();
  });
  it("displays product photos instead of shop avatars and skips broken images", async () => {
    const { user } = mount("/categories/2/products");
    const row = await screen.findByRole("row", { name: /綠茶/ });
    const image = () => within(row).getByRole("presentation");
    expect(image()).toHaveAttribute("src", "https://example.org/product.png");
    fireEvent.error(image());
    expect(image()).toHaveAttribute("src", "https://example.org/variant.png");
    fireEvent.error(image());
    expect(within(row).getByLabelText("無商品圖片")).toBeInTheDocument();
    await user.click(button("查看詳情"));
    const gallery = within(await screen.findByRole("dialog"));
    expect(gallery.getAllByRole("img")).toHaveLength(2);
    fireEvent.error(gallery.getByAltText("商品圖片 1"));
    expect(gallery.getByRole("img")).toHaveAttribute(
      "src",
      "https://example.org/variant.png",
    );
  });
  it("opens the category, pages through products and inspects variants", async () => {
    const { request, user } = mount();
    const row = await screen.findByRole("row", { name: /查看飲料/ });
    await user.click(within(row).getByText(/2026.12.19/));
    await screen.findByText("綠茶");
    expect(screen.getByText("賣家：水滴茶行")).toBeVisible();
    await user.click(button("下一頁"));
    await screen.findByText("紅茶");
    expect(screen.getByText("賣家：未設定名稱")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("商品狀態"), "inactive");
    await screen.findByText("綠茶");
    await user.type(
      screen.getByPlaceholderText("搜尋商品名稱或描述"),
      "tea{Enter}",
    );
    await waitFor(() =>
      expect(request.mock.calls.at(-1)?.[0]).toContain("search=tea"),
    );
    expect(request.mock.calls.at(-1)?.[0]).toContain("status=inactive");
    for (const [url] of request.mock.calls.filter(([url]) =>
      url.includes("/list?"),
    ))
      expect(
        new URL(url, "http://localhost").searchParams.get("categoryId"),
      ).toBe("2");
    await user.click(await screen.findByRole("button", { name: "售價" }));
    await waitFor(() =>
      expect(request.mock.calls.at(-1)?.[0]).toContain("sortBy=price"),
    );
    for (const param of [
      "direction=asc",
      "search=tea",
      "status=inactive",
      "page=1",
    ])
      expect(request.mock.calls.at(-1)?.[0]).toContain(param);
    await user.click(await screen.findByText("查看詳情"));
    await screen.findByText("TEA-30");
    expect(screen.getByRole("dialog")).toHaveTextContent("賣家：水滴茶行");
  });
  it("never loads unfiltered products for a missing category", async () => {
    const { request } = mount("/categories/missing/products");
    await screen.findByText("此分類不存在或已被刪除。");
    expect(request).toHaveBeenCalledTimes(1);
  });
});
