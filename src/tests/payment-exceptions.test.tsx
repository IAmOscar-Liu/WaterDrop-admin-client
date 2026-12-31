import { chooseOption } from "./choose-option";
import { MemoryRouter } from "react-router-dom";
import { QueueCount } from "@/components/layout";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { PaymentExceptionsPage } from "@/pages/payment-exceptions";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(resolved = false, delivery = false) {
  const row = {
    id: "exception",
    reversibleSubsidy: delivery ? 20 : undefined,
    reversibleRefundShipping: delivery ? 49 : undefined,
    buyer: "測試買家",
    orderId: "order",
    attemptId: "attempt",
    amount: 1500,
    method: "ATM",
    source: "query",
    orderStatus: "expired",
    tradeNo: "ECP123",
    merchantTradeNo: "WD123",
    detectedAt: "2026-12-22T17:22:00Z",
    resolvedAt: resolved ? "2026-12-23T00:00:00Z" : null,
    resolution: resolved ? "已退款 · 管理員 test" : null,
  };
  const request = vi
    .spyOn(api, "request")
    .mockResolvedValue({ items: [row], pageSize: 20, total: 1 });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><PaymentExceptionsPage delivery={delivery} /></MemoryRouter>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), request };
}

it("records a completed review with trimmed notes and no client supplied actor", async () => {
  const { user, request } = setup();
  await user.click(await screen.findByText("核對款項"));
  const dialog = within(screen.getByRole("dialog"));
  const confirm = dialog.getByText("確認結案");
  expect(confirm).toBeDisabled();
  await chooseOption(user, dialog.getByRole("combobox"), "已退款");
  await user.type(dialog.getByRole("textbox"), "   ");
  expect(confirm).toBeDisabled();
  await user.type(dialog.getByRole("textbox"), "R123");
  await user.click(confirm);
  expect(await screen.findByText("已儲存結案紀錄。")).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith(
    "/api/admin/payment-exceptions/exception/resolve",
    {
      method: "POST",
      body: JSON.stringify({ outcome: "refunded", notes: "R123" }),
    },
  );
});

it("blocks duplicate review after another administrator resolves the case", async () => {
  const { user, request } = setup();
  await user.click(await screen.findByText("核對款項"));
  request.mockRejectedValueOnce(new ApiError(409, "CONFLICT"));
  await chooseOption(user, screen.getByRole("combobox"), "其他");
  await user.type(screen.getByRole("textbox"), "已核對");
  await user.click(screen.getByText("確認結案"));
  expect(await screen.findByRole("alert")).toHaveTextContent("已結案");
  expect(screen.getByText("確認結案")).toBeDisabled();
});

it("searches resolved cases and displays the saved review read-only", async () => {
  const { user, request } = setup(true);
  await user.click(screen.getByRole("button", { name: "已結案" }));
  await user.type(screen.getByRole("searchbox"), "ECP123{Enter}");
  expect(request).toHaveBeenCalledWith(
    "/api/admin/payment-exceptions?status=resolved&page=1&search=ECP123",
    expect.anything(),
  );
  await user.click(await screen.findByText("查看紀錄"));
  expect(screen.getByText("已退款 · 管理員 test")).toBeInTheDocument();
  expect(screen.queryByText("確認結案")).toBeNull();
});

it("checks a delivery without resolving or changing the order", async () => {
  const request = vi.spyOn(api, "request").mockResolvedValueOnce({
    items: [{ id: "parcel", source: "return", category: "取消後仍寄件", orderId: "order",
      tracking: { status: "in_transit", providerCode: "2068", lastPolledAt: null },
      merchantTradeNo: "RFD1", tradeNo: "998", detectedAt: "2026-12-23T00:00:00Z" }],
    total: 1, pageSize: 20,
  }).mockResolvedValueOnce({status: "2067 已取貨"});
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter><PaymentExceptionsPage delivery /></MemoryRouter>
  </QueryClientProvider>);
  const user = userEvent.setup();
  await user.click(await screen.findByText("核對物流"));
  expect(screen.getByText("退貨包裹運送中")).toBeInTheDocument();
  expect(screen.getByText("2068")).toBeInTheDocument();
  expect(screen.getByText("尚無輪詢紀錄")).toBeInTheDocument();
  await user.click(screen.getByText("查詢綠界狀態"));
  expect(await screen.findByText(/2067 已取貨/)).toBeInTheDocument();
  expect(request).toHaveBeenLastCalledWith("/api/admin/delivery-exceptions/parcel/query",
    {method: "POST", body: "{}"});
});

it("requires explicit zero-cost evidence for a shortage subsidy credit", async () => {
  const {user,request} = setup(false,true);
  await user.click(await screen.findByText("核對物流"));
  const dialog = within(screen.getByRole("dialog"));
  await chooseOption(user, dialog.getByRole("combobox"), "物流已處理");
  await user.type(dialog.getByRole("textbox"),"核對完成");
  expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await user.click(dialog.getByRole("checkbox"));
  const confirm = dialog.getByText("退回 NT$ 69 並結案");
  expect(confirm).toBeDisabled();
  await user.type(dialog.getByLabelText("未收費依據"),"mock invoice 123");
  await user.click(confirm);
  expect(await screen.findByText("已儲存結案紀錄。")).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith("/api/admin/delivery-exceptions/exception/resolve",{
    method:"POST",
    body:JSON.stringify({outcome:"handled",notes:"核對完成",subsidyReversal:{amount:69,evidence:"mock invoice 123"}})
  });
});

it("refreshes the logistics list and badge together without a reload", async () => {
  vi.useFakeTimers();
  try {
    const request = vi.spyOn(api, "request")
      .mockResolvedValueOnce({ items: [], total: 0, pageSize: 20 })
      .mockResolvedValue({ items: [{ id: "new", buyer: "新案件", detectedAt: new Date().toISOString() }], total: 1, pageSize: 20 });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <aside><QueueCount to="/delivery-exceptions" /></aside>
        <MemoryRouter><PaymentExceptionsPage delivery /></MemoryRouter>
      </QueryClientProvider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByRole("complementary")).toBeEmptyDOMElement();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.getByRole("complementary")).toHaveTextContent("1");
    expect(screen.getByText("新案件")).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it("updates an open outbound review from the queue without querying ECPay", async () => {
  const client = new QueryClient();
  const result = (status: string) => ({
    items: [{ id: "out", source: "outbound", detectedAt: "2026-12-23T00:00:00Z",
      tracking: { status, providerCode: null, lastPolledAt: "2026-12-23T02:35:00Z" } }],
    total: 1, pageSize: 20,
  });
  const request = vi.spyOn(api, "request").mockResolvedValueOnce(result("shipped"))
    .mockResolvedValue(result("ready_for_pickup"));
  render(<QueryClientProvider client={client}>
    <MemoryRouter><PaymentExceptionsPage delivery /></MemoryRouter>
  </QueryClientProvider>);
  await userEvent.setup().click(await screen.findByText("核對物流"));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("已出貨")).toBeInTheDocument();
  expect(dialog.getByText(/10:35/)).toBeInTheDocument();
  await act(async () => { await client.refetchQueries(); });
  expect(await dialog.findByText("待買家取件")).toBeInTheDocument();
  expect(request.mock.calls.every(([path]) => !String(path).endsWith("/query"))).toBe(true);
});
