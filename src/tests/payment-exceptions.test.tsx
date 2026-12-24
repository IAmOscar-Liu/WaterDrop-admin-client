import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { PaymentExceptionsPage } from "@/pages/payment-exceptions";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(resolved = false) {
  const row = {
    id: "exception",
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
      <PaymentExceptionsPage />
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
  await user.selectOptions(dialog.getByRole("combobox"), "refunded");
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
  await user.selectOptions(screen.getByRole("combobox"), "other");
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
      merchantTradeNo: "RFD1", tradeNo: "998", detectedAt: "2026-12-23T00:00:00Z" }],
    total: 1, pageSize: 20,
  }).mockResolvedValueOnce({status: "2067 已取貨"});
  render(<QueryClientProvider client={new QueryClient()}>
    <PaymentExceptionsPage delivery />
  </QueryClientProvider>);
  const user = userEvent.setup();
  await user.click(await screen.findByText("核對物流"));
  await user.click(screen.getByText("查詢綠界狀態"));
  expect(await screen.findByText(/2067 已取貨/)).toBeInTheDocument();
  expect(request).toHaveBeenLastCalledWith("/api/admin/delivery-exceptions/parcel/query",
    {method: "POST", body: "{}"});
});
