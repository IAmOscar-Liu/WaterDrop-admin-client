import { chooseOption } from "./choose-option";
import { SupportPage } from "@/pages/support";
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SellersPage, SellerProfilePage } from "@/pages/sellers";

afterEach(() => { vi.restoreAllMocks(); });

// The shared shipping rate lookup uses POST to read a batch of account IDs.
function readOnly([path, options]: Parameters<typeof api.request>) {
  return !options?.method || (path === "/api/delivery/shipping-fee" && options.method === "POST" &&
    options.body === JSON.stringify({ accountIds: ["seller-id"] }));
}

async function setup(overrides = {}, fail = false, url = "/sellers", deliveryOverrides = {}, noThresholds = false) {
  const user = userEvent.setup();
  const account = {
    id: "seller-id", role: "seller", status: "active", name: "晴天商店",
    email: "shop@example.test", isEmailVerified: true, isProfileComplete: true,
    avatar_url: "/shop.jpg", realName: "王小明", phone: "0900000000", deletedAt: null as string | null,
    companyInfo: { companyName: "晴天公司", bankAccount: "secret-account" },
    ...overrides,
  };
  let deleted = false;
  const request = vi.spyOn(api, "request").mockImplementation(async (path, options) => {
    if (path === "/api/delivery/shipping-fee") return {
      "seller-id": noThresholds ? {} : { UNIMARTC2CFreeShippingThreshold: 199, FAMIC2CFreeShippingThreshold: 199,
        homeDeliveryFreeShippingThreshold: 1200, homeDeliveryRefrigFreeShippingThreshold: 0 },
    };
    if (path.startsWith("/api/admin/account/list?"))
      return { accounts: [{ ...account }], counts: { all: 30, active: 25, inactive: 5, banned: 0 }, total: 30, totalPages: 2 };
    if (path === "/api/admin/account/seller-id") {
      if (options?.method === "DELETE") account.deletedAt = "2026-12-31";
      return { ...account };
    }
    if (path.startsWith("/api/admin/product/list?sellerId=seller-id&")) {
      const products = deleted ? [] : [{ id: "p1", name: "晴天傘", sellerId: account.id, status: "active",
        avatar: "/shop.jpg", variants: [{ id: "v", images: ["https://example.test/variant.jpg"] }],
        images: ["https://example.test/product.jpg"], advertisement: { title: "雨季", video_url: "/rain.mp4" } }];
      return { products, total: products.length, totalPages: 1 };
    }
    if (path === "/api/admin/product/p1" && options?.method === "DELETE") {
      deleted = true;
      return {};
    }
    if (path.startsWith("/api/admin/delivery/list?sellerId=seller-id&"))
      return { deliveries: [{ id: "parcel", status: "pending", LogisticsType: "home_delivery", items: [
        { id: "1", productNameAtSale: "晴天傘", quantity: 2, product: { sellerId: account.id } },
        { id: "2", productNameAtSale: "其他店商品", quantity: 1, product: { sellerId: "other" } },
      ] }], total: 1, totalPages: 1 };
    if (path.startsWith("/api/admin/refund/list?sellerId=seller-id&"))
      return { refunds: [{ id: "r1", reason: "破損", status: "pending",
        orderItem: { order: { merchantTradeNo: "TEST" }, productNameAtSale: "晴天傘" } }], total: 1, totalPages: 1 };
    if (path === "/api/admin/account/update") {
      if (fail) throw new ApiError(403, "FORBIDDEN");
      account.status = JSON.parse(String(options?.body)).status;
      return account;
    }
    if (path.startsWith("/api/admin/seller-support/list?")) return { rooms: [], total: 0, page: 1, totalPages: 0 };
    if (path.startsWith("/api/admin/seller-support/history/")) return { messages: [] };
    if (path === "/api/admin/delivery/parcel") return {
      id: "parcel", status: "shipped", LogisticsType: "home_delivery", createdAt: "2026-12-31T10:28:00Z",
      metadata: { temperature: "refrigerated", dispatch: { method: "carrier", carrier: "黑貓", trackingNumber: "001234" } },
      items: [{ id: "i", productNameAtSale: "晴天傘", product: { sellerId: account.id }, quantity: 2, unitPriceAtSale: 80 }],
      logs: [{ id: "log", status: "shipped", RtnMsg: "物流中心已收件" }],
      ...deliveryOverrides,
    };
    if (path === "/api/admin/refund/r1") return {
      id: "r1", status: "processing", reason: "破損", paidRefundAmount: 160, quantity: 2,
      orderItem: { productNameAtSale: "晴天傘", product: { sellerId: account.id }, order: { merchantTradeNo: "TEST" } },
      metadata: { homeReturn: { status: "in_transit", arrangement: { method: "buyer_sends", tracking: "RETURN123" } } },
      logs: [{ id: "l", status: "processing", message: "已同意退貨" }],
    };
    const reports = "/api/admin/seller-earnings/";
    const totals = { gross: "1000.000000", commission: "100", shipping: "30", netCash: "840", netCoins: "900" };
    if (path.startsWith(reports + "overview?")) return {
      ...totals, accountingWarnings: [], coverageStart: "2026-01-01", withdrawableAmount: "930.000000",
      advertisementSpend: "1234567890123456.000001", convertedCoins: "12345678901234560.50001",
      cashBalance: "12092.764576", coinBalance: "1349.99998", shipping: "-2469.500000",
    };
    if (path.startsWith(reports + "orders?")) return {
      total: 21, orders: [{ ...totals, netCash: "387.000001", netCoins: "458.99999", commission: "28.1", orderId: "order-1", merchantTradeNo: "TRADE123", extraRefund: "0" }],
    };
    if (path.startsWith(reports + "transaction-report?")) return {
      total: 1, transactions: [{ id: "event-1", type: "release", cash: "0", coinValue: "0",
        detail: { cash: "-0.499999", coinValue: "1.250001" } }],
    };
    throw Error("Unexpected request");
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/seller-support" element={<SupportPage seller />} />
          <Route path="/sellers" element={<SellersPage />} />
          <Route path="/sellers/:sellerId" element={<SellerProfilePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  if (!url.startsWith("/seller-support")) await screen.findByText("晴天商店");
  return { request, user };
}

it("requests sellers only and resets pagination on search and status changes", async () => {
  const { request, user } = await setup();
  const path = "/api/admin/account/list?role=seller&page=";
  expect(screen.getByRole("heading", { name: "賣家管理", level: 1 })).toBeInTheDocument();
  expect(request.mock.calls[0][0]).toBe(path + "1&limit=20&status=active");
  await user.click(screen.getByText("下一頁"));
  expect(request.mock.calls.at(-1)?.[0]).toBe(path + "2&limit=20&status=active");
  await user.type(screen.getByLabelText("店名或信箱"), "a+b{Enter}");
  const tabs = within(screen.getByRole("group", { name: "篩選帳號狀態" }));
  expect(await tabs.findByRole("button", { name: "啟用 25" })).toHaveAttribute("aria-pressed", "true");
  expect(tabs.getAllByRole("button").map(button => button.textContent)).toEqual(["啟用 25", "停用 5", "封鎖 0", "全部 30"]);
  await user.click(tabs.getByRole("button", { name: "停用 5" }));
  expect(request.mock.calls.at(-1)?.[0]).toBe(path + "1&limit=20&search=a%2Bb&status=inactive");
});

async function acknowledge(user: ReturnType<typeof userEvent.setup>, action: string, button: string) {
  const checkbox = screen.getByRole("checkbox", { name: "我已核對操作對象，並了解「" + action + "」的影響。" });
  const confirm = screen.getByRole("button", { name: button });
  expect(checkbox).not.toBeChecked();
  expect(confirm).toBeDisabled();
  await user.click(confirm);
  await user.click(checkbox);
  expect(confirm).toBeEnabled();
  return confirm;
}

it.each(["停用", "封鎖"])("explains %s before any account write and supports cancellation", async (action) => {
  const { request, user } = await setup();
  await user.click(screen.getByText("查看詳情"));
  await user.click(await screen.findByRole("button", { name: "設定" }));
  await user.click(await screen.findByText(action + "帳號"));
  const dialog = screen.getByRole("dialog", { name: "確認" + action + "賣家帳號？" });
  expect(dialog).toHaveTextContent("晴天商店 · shop@example.test");
  expect(dialog).toHaveTextContent("啟用 → " + action);
  expect(dialog).toHaveTextContent("停用與封鎖的權限限制相同");
  expect(dialog).toHaveTextContent("可隨時重新啟用");
  expect(dialog).toHaveTextContent("賣家與所屬員工將無法登入");
  expect(dialog).toHaveTextContent("App 會隱藏這家店的商品與廣告");
  const confirm = await acknowledge(user, action + "賣家帳號", "確認" + action);
  await user.click(screen.getByRole("checkbox"));
  expect(confirm).toBeDisabled();
  await user.click(screen.getByText("取消"));
  expect(request.mock.calls.every(readOnly)).toBe(true);
});

it("shows seller details and requires confirmation before submitting only the status", async () => {
  const { request, user } = await setup();
  await user.click(screen.getByText("查看詳情"));
  const details = await screen.findByRole("button", { name: "詳細資料", expanded: false });
  expect(screen.queryByText("晴天公司")).toBeNull();
  expect(screen.getByText("0900000000")).toBeInTheDocument();
  await user.click(details);
  expect(screen.getByText("晴天公司")).toBeInTheDocument();
  expect(screen.queryByText("secret-account")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "晴天商店" }).parentElement).toHaveTextContent("啟用");
  expect(screen.queryByText(/^(停用帳號|封鎖帳號|刪除賣家帳號)$/)).toBeNull();
  await user.click(await screen.findByRole("button", { name: "設定" }));
  await user.click(screen.getByText("封鎖帳號"));
  await acknowledge(user, "封鎖賣家帳號", "確認封鎖");
  await user.click(screen.getByText("取消"));
  expect(request.mock.calls.some(([, opts]) => opts?.method === "PUT")).toBe(false);
  await user.click(await screen.findByRole("button", { name: "設定" }));
  await user.click(screen.getByText("封鎖帳號"));
  await user.click(await acknowledge(user, "封鎖賣家帳號", "確認封鎖"));
  await screen.findByText("晴天商店 的帳號已封鎖。");
  expect(request).toHaveBeenCalledWith("/api/admin/account/update", {
    method: "PUT", body: JSON.stringify({ id: "seller-id", status: "banned" }),
  });
  await waitFor(() => expect(screen.getByText("封鎖")).toBeInTheDocument());
});

it("keeps failed reactivation visible and does not enable chat", async () => {
  const { user } = await setup({ status: "inactive" }, true);
  await user.click(screen.getByText("查看詳情"));
  await user.click(await screen.findByRole("button", { name: "設定" }));
  await user.click(await screen.findByText("啟用帳號"));
  await user.click(screen.getByText("確認啟用"));
  expect(await screen.findByRole("alert")).toHaveTextContent("您沒有執行此操作的權限");
  await user.keyboard("{Escape}");
  await user.click(screen.getByText(/返回賣家管理/));
  await screen.findByText("晴天商店");
  expect(screen.getByText("聯絡賣家")).toBeDisabled();
});

it.each([
  [false, false, "待驗證信箱", "0"],
  [false, true, "待驗證信箱", "1"],
  [true, false, "待補基本資料", "1"],
  [true, true, "開通完成", "2"],
] as const)("shows the next onboarding step for email=%s and profile=%s", async (email, profile, label, done) => {
  await setup({ isEmailVerified: email, isProfileComplete: profile, missingProfileFields: ["realName", "phone"] });
  expect(screen.getByText(label)).toBeInTheDocument();
  const progress = screen.getByRole("progressbar", { name: "開通進度" });
  expect(progress).toHaveAttribute("aria-valuenow", done);
  expect(progress).toHaveAttribute("aria-valuemax", "2");
  expect(!!screen.queryByText(/姓名、手機/)).toBe(!profile);
  if (email && profile) expect(screen.getByRole("link", { name: "聯絡賣家" })).toBeInTheDocument();
  else expect(screen.getByText("聯絡賣家")).toBeDisabled();
});

it("keeps account suspension independent of completed onboarding", async () => {
  await setup({ status: "inactive" });
  expect(screen.getByText("開通完成")).toBeInTheDocument();
  expect(screen.getByText("聯絡賣家")).toBeDisabled();
});

it("opens the selected seller's support thread without sending a message", async () => {
  const { request, user } = await setup();
  const link = screen.getByRole("link", { name: "聯絡賣家" });
  expect(link).toHaveAttribute("href", "/seller-support?sellerId=seller-id");
  await user.click(link);
  await screen.findByRole("button", { name: "發起對話" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await screen.findByLabelText("輸入訊息");
  expect(request).toHaveBeenCalledWith("/api/admin/seller-support/history/seller-id?limit=40", expect.anything());
  expect(request.mock.calls.every(readOnly)).toBe(true);
});

it("uses product photos then variant photos and never the shop avatar", async () => {
  await setup({}, false, "/sellers/seller-id?tab=product");
  const row = (await screen.findByText("晴天傘")).closest("article")!;
  expect(row.querySelector("img")).toHaveAttribute("src", "https://example.test/product.jpg");
  fireEvent.error(row.querySelector("img")!);
  expect(row.querySelector("img")).toHaveAttribute("src", "https://example.test/variant.jpg");
  fireEvent.error(row.querySelector("img")!);
  expect(within(row).getByText("無圖片")).toBeInTheDocument();
  expect(within(row).getByRole("button", { name: "查看" })).toBeInTheDocument();
  expect(within(row).getByRole("button", { name: "刪除" })).toBeInTheDocument();
});

it("shows shop contact details, opens its ad and keeps shipments and returns read-only", async () => {
  const { request, user } = await setup();
  expect(screen.getByAltText("晴天商店")).toHaveAttribute("src", "/shop.jpg");
  expect(screen.getByText("王小明")).toBeInTheDocument();
  expect(screen.getByText("0900000000")).toBeInTheDocument();
  const link = screen.getByRole("link", { name: "查看詳情" });
  expect(link).toHaveAttribute("href", "/sellers/seller-id");
  await user.click(link);
  await user.click(await screen.findByText("查看"));
  expect(document.querySelector("video")).toHaveAttribute("src", "/rain.mp4");
  await user.keyboard("{Escape}");
  await user.click(screen.getByText("運單"));
  await screen.findByText(/晴天傘.*× 2/);
  expect(screen.queryByText(/其他店商品/)).not.toBeInTheDocument();
  expect(screen.queryByText("登記出貨")).not.toBeInTheDocument();
  await user.click(screen.getByText("退貨與退款"));
  await screen.findByText(/破損/);
  expect(request.mock.calls.every(readOnly)).toBe(true);
});

it("requires a separate confirmation for product and account soft deletion", async () => {
  const { request, user } = await setup();
  await user.click(screen.getByText("查看詳情"));
  await user.click(await screen.findByText("刪除"));
  await acknowledge(user, "刪除商品", "確認刪除");
  await user.click(screen.getByText("取消"));
  expect(request.mock.calls.some(([, opts]) => opts?.method === "DELETE")).toBe(false);
  await user.click(screen.getByText("刪除"));
  await user.click(await acknowledge(user, "刪除商品", "確認刪除"));
  await screen.findByText("尚無商品與廣告紀錄");
  expect(request).toHaveBeenCalledWith("/api/admin/product/p1", { method: "DELETE" });
  await user.click(await screen.findByRole("button", { name: "設定" }));
  await user.click(screen.getByText("刪除賣家帳號"));
  const dialog = screen.getByRole("dialog", { name: "確認刪除賣家帳號？" });
  expect(dialog).toHaveTextContent("App 會隱藏商品與廣告");
  expect(dialog).toHaveTextContent("原信箱無法重新註冊");
  expect(dialog).toHaveTextContent("現有登入都會失效");
  expect(dialog).toHaveTextContent("目前無法復原");
  await acknowledge(user, "刪除賣家帳號", "確認刪除賣家帳號");
  await user.click(screen.getByText("取消"));
  expect(request).not.toHaveBeenCalledWith("/api/admin/account/seller-id", { method: "DELETE" });
  await user.click(screen.getByText("刪除賣家帳號"));
  await user.click(await acknowledge(user, "刪除賣家帳號", "確認刪除賣家帳號"));
  await screen.findByText("已刪除");
  expect(request).toHaveBeenCalledWith("/api/admin/account/seller-id", { method: "DELETE" });
  expect(screen.queryByRole("button", { name: "設定" })).toBeNull();
});

it("filters each seller tab independently and reads shipment and return history while suspended", async () => {
  const { request, user } = await setup({ status: "inactive" });
  await user.click(screen.getByText("查看詳情"));
  await screen.findByText(/App 已隱藏此店/);
  async function filter(label: string, kind: string, status: string) {
    const options: Record<string, string> = { inactive: "下架", shipped: "已出貨", processing: "處理中" };
    await chooseOption(user, screen.getByLabelText(label + "狀態"), options[status]);
    expect(request.mock.calls.at(-1)?.[0]).toBe(
      "/api/admin/" + kind + "/list?sellerId=seller-id&page=1&limit=10&status=" + status,
    );
  }
  await filter("商品與廣告", "product", "inactive");
  await user.click(screen.getByText("運單"));
  await filter("運單", "delivery", "shipped");
  await user.click(await screen.findByRole("button", { name: "查看" }));
  await screen.findByText("物流中心已收件");
  const shipment = screen.getByRole("dialog", { name: /運單詳情/ });
  expect(shipment).toHaveTextContent("冷藏宅配");
  expect(shipment).toHaveTextContent("001234");
  await user.keyboard("{Escape}");
  await user.click(screen.getByText("退貨與退款"));
  await filter("退貨與退款", "refund", "processing");
  await user.click(await screen.findByRole("button", { name: "查看" }));
  await screen.findByText("已同意退貨");
  const refund = screen.getByRole("dialog", { name: /退貨與退款詳情/ });
  expect(refund).toHaveTextContent("RETURN123");
  expect(refund).toHaveTextContent("NT$ 160");
  await user.keyboard("{Escape}");
  await user.click(screen.getByText("運單"));
  expect(screen.getByLabelText("運單狀態")).toHaveTextContent("已出貨");
  expect(request.mock.calls.every(readOnly)).toBe(true);
});

it("loads only the selected seller report, carries Taipei dates through dialogs and paginates on demand", async () => {
  const { request, user } = await setup({ status: "inactive" });
  const reports = () => request.mock.calls.map(([url]) => url).filter(url => url.includes("/seller-earnings/"));
  await user.click(screen.getByText("查看詳情"));
  await screen.findByText("查看");
  expect(reports()).toHaveLength(0);
  await user.click(screen.getByText("資金與收益總覽"));
  await screen.findByText("可提領合計 NT$ 930");
  for (const amount of ["1,234,567,890,123,456", "12,345,678,901,234,561", "12,093", "1,350", "−2,470"]) {
    expect(screen.getByText(amount)).toBeInTheDocument();
  }
  expect(reports()).toHaveLength(1);
  expect(reports()[0]).toContain("/api/admin/seller-earnings/overview?sellerId=seller-id&startAt=");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.type(screen.getByLabelText("收益開始日期"), "2026-12-01");
  await user.type(screen.getByLabelText("收益結束日期"), "2026-12-31");
  expect(reports()).toHaveLength(1);
  await user.click(screen.getByText("套用自訂期間"));
  await user.click(await screen.findByText("訂單拆帳明細"));
  await screen.findByText("TRADE123");
  const orders = within(screen.getByRole("dialog"));
  for (const amount of ["387", "459", "28"]) {
    expect(orders.getByText(amount)).toBeInTheDocument();
  }
  await user.click(screen.getByText("下一頁"));
  await screen.findByText("TRADE123");
  expect(reports().at(-1)).toContain("page=2&limit=20");
  await user.keyboard("{Escape}");
  await user.click(screen.getByText("收益交易紀錄"));
  await screen.findByText("收益解鎖");
  const transactions = within(screen.getByRole("dialog"));
  expect(transactions.getByText("13")).toBeInTheDocument();
  expect(transactions.getByText("0")).toBeInTheDocument();
  expect(reports().map(path => path.split("?")[0].split("/").pop())).toEqual([
    "overview", "overview", "orders", "orders", "transaction-report",
  ]);
  for (const path of reports().slice(1)) {
    const query = new URLSearchParams(path.split("?")[1]);
    expect(query.get("sellerId")).toBe("seller-id");
    expect(query.get("startAt")).toBe("2026-12-01T00:00:00.000+08:00");
    expect(query.get("endAt")).toBe("2026-12-31T23:59:59.999+08:00");
  }
  expect(request.mock.calls.every(readOnly)).toBe(true);
});

it("matches Horizon calendar presets at Taipei midnight and supports one-sided dates", async () => {
  const { request, user } = await setup();
  await user.click(screen.getByText("查看詳情"));
  await user.click(await screen.findByText("資金與收益總覽"));
  await screen.findByText("訂單拆帳明細");
  const latest = () => new URLSearchParams(request.mock.calls.at(-1)![0].split("?")[1]);
  expect(screen.getByRole("button", { name: "近 30 天" })).toHaveAttribute("aria-pressed", "true");
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-12-31T16:00:01Z"));
    for (const [label, start] of [["今日", "2026-12-31"], ["近 7 天", "2026-12-25"], ["近 30 天", "2026-12-02"]]) {
      await user.click(screen.getByRole("button", { name: label }));
      expect(latest().get("startAt")).toBe(start + "T16:00:00.000Z");
      expect(latest().get("endAt")).toBe("2026-12-31T16:00:01.000Z");
    }
    vi.setSystemTime(new Date("2026-12-31T16:01:01Z"));
    await user.click(screen.getByText("重新整理"));
    expect(latest().get("endAt")).toBe("2026-12-31T16:01:01.000Z");
  } finally {
    vi.useRealTimers();
  }
  await user.type(screen.getByLabelText("收益結束日期"), "2026-12-31");
  await user.click(screen.getByText("套用自訂期間"));
  expect(latest().has("startAt")).toBe(false);
  expect(latest().get("endAt")).toBe("2026-12-31T23:59:59.999+08:00");
  await user.click(screen.getByRole("button", { name: "全部" }));
  expect(screen.getByLabelText("收益結束日期")).toHaveValue("");
  expect(latest().toString()).toBe("sellerId=seller-id");
});

it.each(["訂單拆帳明細", "收益交易紀錄"])("limits %s independently when the overview shows all history", async title => {
  const { request, user } = await setup();
  await user.click(screen.getByText("查看詳情"));
  await user.click(await screen.findByText("資金與收益總覽"));
  await user.click(screen.getByRole("button", { name: "全部" }));
  await user.click(await screen.findByText(title));
  const dialog = within(await screen.findByRole("dialog", { name: title }));
  expect(dialog.queryByRole("button", { name: "全部" })).toBeNull();
  expect(dialog.getByRole("button", { name: "近 30 天" })).toHaveAttribute("aria-pressed", "true");
  const params = () => new URLSearchParams(request.mock.calls.at(-1)![0].split("?")[1]);
  expect(params().has("startAt")).toBe(true);
  expect(params().has("endAt")).toBe(true);
  if (title === "訂單拆帳明細") {
    await user.click(await dialog.findByText("下一頁"));
    expect(params().get("page")).toBe("2");
  }
  const before = request.mock.calls.length;
  const end = dialog.getByLabelText("明細結束日期");
  const apply = dialog.getByText("套用自訂期間");
  await user.type(dialog.getByLabelText("明細開始日期"), "2026-01-01");
  await user.click(apply);
  expect(dialog.getByRole("alert")).toHaveTextContent("90 天");
  await user.type(end, "2026-04-01");
  await user.click(apply);
  expect(request).toHaveBeenCalledTimes(before);
  await user.clear(end);
  await user.type(end, "2026-03-31");
  await user.click(apply);
  expect(request).toHaveBeenCalledTimes(before + 1);
  expect(params().get("page")).toBe("1");
  expect(params().get("endAt")).toBe("2026-03-31T23:59:59.999+08:00");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("button", { name: "全部" })).toHaveAttribute("aria-pressed", "true");
});

it("restores a revenue dialog directly without first loading unrelated tabs", async () => {
  const { request, user } = await setup({}, false,
    "/sellers/seller-id?tab=revenue&period=all&report=orders&ordersPeriod=2026-11-01..2026-11-30&ordersPage=2&ordersSize=10");
  const dialog = within(await screen.findByRole("dialog", { name: "訂單拆帳明細" }));
  await dialog.findByText("TRADE123");
  expect(dialog.getByLabelText("明細開始日期")).toHaveValue("2026-11-01");
  expect(dialog.getByLabelText("明細結束日期")).toHaveValue("2026-11-30");
  expect(dialog.getByText("2 / 3")).toBeInTheDocument();
  const paths = request.mock.calls.map(([path]) => path);
  expect(paths).toContain("/api/delivery/shipping-fee");
  expect(paths).toHaveLength(4);
  expect(paths).toContain("/api/admin/seller-earnings/overview?sellerId=seller-id");
  expect(paths.find(path => path.includes("/orders?"))).toContain("page=2&limit=10");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("button", { name: "全部" })).toHaveAttribute("aria-pressed", "true");
});

it("restores the selected delivery and returns to the original filtered seller page", async () => {
  const { request, user } = await setup({}, false,
    "/sellers/seller-id?search=a%2Bb&page=2&size=10&status=active&tab=delivery&deliveryStatus=shipped&deliverySize=50&record=parcel");
  await screen.findByText("物流中心已收件");
  expect(request.mock.calls.map(([path]) => path)).toContain("/api/admin/delivery/list?sellerId=seller-id&page=1&limit=50&status=shipped");
  await user.keyboard("{Escape}");
  await user.click(screen.getByText(/返回賣家管理/));
  await screen.findByText("查看詳情");
  expect(screen.getByLabelText("店名或信箱")).toHaveValue("a+b");
  expect(request.mock.calls.at(-1)?.[0]).toBe("/api/admin/account/list?role=seller&page=2&limit=10&search=a%2Bb&status=active");
  expect(screen.getByText("查看詳情")).toHaveAttribute("href", "/sellers/seller-id?page=2&size=10&search=a%2Bb&status=active");
});

it("ignores unlisted record IDs and destructive actions in a profile link", async () => {
  const { request } = await setup({}, false, "/sellers/seller-id?tab=refund&record=other&action=delete&acknowledged=true");
  await screen.findByRole("button", { name: "查看" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(request.mock.calls.filter(([path]) => path !== "/api/delivery/shipping-fee")).toHaveLength(2);
});

it("keeps an invalid detail URL within the 30-day default", async () => {
  const { request } = await setup({}, false,
    "/sellers/seller-id?tab=revenue&period=all&report=transactions&transactionsPeriod=2026-01-01..2026-12-31&transactionsSize=999");
  await screen.findByText("收益解鎖");
  const path = request.mock.calls.find(([url]) => url.includes("/transaction-report?"))![0];
  const params = new URLSearchParams(path.split("?")[1]);
  const span = Date.parse(params.get("endAt")!) - Date.parse(params.get("startAt")!);
  expect(Math.floor(span / 86400000)).toBe(29);
  expect(params.get("limit")).toBe("20");
});

it("restores a new seller thread on a direct support link without sending anything", async () => {
  const { request } = await setup({}, false, "/seller-support?sellerId=seller-id");
  await screen.findByLabelText("輸入訊息");
  expect(screen.getByText("晴天商店")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(request.mock.calls.every(readOnly)).toBe(true);
});

it("keeps unavailable sellers out of the composer when opening saved support links", async () => {
  const { request } = await setup({ status: "banned" }, false, "/seller-support?sellerId=seller-id");
  await screen.findByText("目前無法聯絡此賣家。");
  expect(screen.queryByLabelText("輸入訊息")).toBeNull();
  expect(request.mock.calls.some(([url]) => url.includes("/history/"))).toBe(false);
});

it("restores 全部 from the URL and omits the account status filter", async () => {
  const { request } = await setup({}, false, "/sellers?status=all");
  expect(screen.getByRole("button", { name: "全部 30" })).toHaveAttribute("aria-pressed", "true");
  expect(request.mock.calls[0][0]).toBe("/api/admin/account/list?role=seller&page=1&limit=20");
  expect(screen.getByText("查看詳情")).toHaveAttribute("href", "/sellers/seller-id?status=all");
});


it.each(["home_delivery", "virtual"])("shows creation before manual dispatch for %s and labels the test deadline", async LogisticsType => {
  await setup({}, false, "/sellers/seller-id?tab=delivery&record=parcel", {
    LogisticsType, status: "pending", metadata: {}, logs: [],
    items: [{ id: "i", productNameAtSale: "晴天傘", product: { sellerId: "seller-id" }, quantity: 1,
      refundWindowSource: "payment_for_testing", refundDeadlineAt: "2027-01-01T05:39:59Z" }],
  });
  await screen.findByText("訂單處理中(賣家已收到訂單資料)");
  expect(screen.getByText(/測試退貨期限（付款起算）.*2027\/01\/01 13:39/)).toBeInTheDocument();
  expect(screen.queryByText("尚無處理紀錄")).not.toBeInTheDocument();
});

it("preserves existing pending history without a second creation entry", async () => {
  await setup({}, false, "/sellers/seller-id?tab=delivery&record=parcel", {
    logs: [{ id: "log", status: "pending", message: "已建單" }],
  });
  await screen.findByText("已建單");
  expect(screen.queryByText("訂單處理中(賣家已收到訂單資料)")).not.toBeInTheDocument();
});

it("separates current channel settings from the saved delivery threshold", async () => {
  await setup({}, false, "/sellers/seller-id?tab=delivery&record=parcel", {
    fee: 120, feeDeduction: 120,
    order: { shippingInfo: { nonCvsPickupGroup: [
      { products: [{ variantId: "other" }], freeShippingThreshold: 600 },
      { products: [{ variantId: "v" }], freeShippingThreshold: 900 },
    ] } },
    items: [{ id: "i", productVariantId: "v", productNameAtSale: "晴天傘", quantity: 2,
      unitPriceAtSale: 600, product: { sellerId: "seller-id" } }],
  });
  const rates = within(await screen.findByLabelText("目前免運門檻"));
  expect(await rates.findAllByText("滿 NT$ 199 免運")).toHaveLength(2);
  expect(rates.getByText("萊爾富").parentElement).toHaveTextContent("未設定");
  expect(rates.getByText("常溫宅配").parentElement).toHaveTextContent("滿 NT$ 1,200 免運");
  expect(rates.getByText("冷藏宅配").parentElement).toHaveTextContent("一律免運");
  expect((await screen.findByText("運費減免(滿 NT$ 900 免運)")).parentElement).toHaveTextContent("− NT$ 120");
});

it("explains earnings, wallet and ad figures without changing the report", async ({ onTestFinished }) => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const { user } = await setup({}, false, "/sellers/seller-id?tab=revenue");
  const shipping = await screen.findByRole("button", { name: "運費淨額說明" });
  await user.hover(shipping);
  expect(await screen.findByRole("tooltip")).toHaveTextContent("負數表示支出高於收入");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("tooltip")).toBeNull();
  await user.click(screen.getByRole("button", { name: "可提領說明" }));
  expect(await screen.findByRole("tooltip")).toHaveTextContent("餘數留在錢包");
  await user.keyboard("{Escape}");
  const coins = screen.getByRole("button", { name: "折算金幣說明" });
  await user.click(screen.getByRole("button", { name: "期間廣告費說明" }));
  await user.tab();
  expect(coins).toHaveFocus();
  expect(await screen.findByRole("tooltip")).toHaveTextContent("不會另外入帳");
});

it("summarizes unset shipping thresholds once", async () => {
  await setup({}, false, "/sellers/seller-id", {}, true);
  const rates = within(await screen.findByLabelText("目前免運門檻"));
  expect(await rates.findByText("所有通路皆未設定")).toBeInTheDocument();
  expect(rates.queryByText("未設定")).toBeNull();
});
