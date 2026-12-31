import { chooseOption } from "./choose-option";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { api } from "@/lib/api";
import { WalletRequests } from "@/pages/wallet-requests";
import {
  type Direction,
  type Status,
  validAmounts,
} from "@/lib/wallet-requests";

afterEach(() => vi.restoreAllMocks());
function setup(
  direction: Direction,
  status: Status = "pending",
  hasBank = true,
  mockPayout = false,
) {
  const user = userEvent.setup();
  const row = {
    id: "abc123",
    direction,
    status,
    sellerName: "測試商店",
    sellerId: "seller",
    wallet:
      direction === "deposit" ? ("advertising" as const) : ("revenue" as const),
    requestedCash: "100.000000",
    cash: "100.000000",
    coins: direction === "deposit" ? "0.000000" : "100.000000",
    requestedCoins: direction === "deposit" ? "0.000000" : "100.000000",
    createdAt: "2026-12-30T00:00:00Z",
    updatedAt: "2026-12-30T00:00:00Z",
    history: [{ status, at: "2026-12-30T00:00:00Z", actorName: "審核員" }],
  };
  const patch = vi.fn();
  const mock = vi
    .spyOn(api, "request")
    .mockImplementation(async (path, options) => {
      if (options?.method === "PATCH") {
        const input = JSON.parse(String(options.body));
        patch(input);
        return { ...row, status: input.action };
      }
      if (path.includes("/summary"))
        return {
          debt: "0",
          withdrawableCash: "300",
          withdrawableCoins: "100",
          captureReservedAmount: "0",
        };
      if (path.endsWith("/abc123"))
        return {
          mockPayout,
          request: row,
          bank: hasBank
            ? {
                bankCode: "009",
                bankAccountName: "店家",
                bankAccount: "0012300",
                version: "v1",
              }
            : null,
        };
      return { requests: [row], total: 1, totalPages: 1 };
    });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/?status=" + status]}>
        <WalletRequests direction={direction} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const click = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  const confirm = async () => {
    expect(screen.getByRole("button", { name: "確認送出" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    await click("確認送出");
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
  };
  return { row, user, click, confirm, patch, mock };
}
it("credits only a verified receipt and keeps decimal precision", async () => {
  const { click, user, confirm, patch, mock } = setup("deposit");
  await click("審核");
  expect(mock.mock.calls[0][0]).toContain("direction=deposit");
  const input = await screen.findByLabelText(/實收入帳金額/);
  await user.clear(input);
  await user.type(input, "101");
  expect(screen.getByText("確認入帳")).toBeDisabled();
  await user.clear(input);
  await user.type(input, "90.25");
  await click("確認入帳");
  await confirm();
  expect(patch).toHaveBeenCalledWith({
    cash: "90.25",
    coins: "0",
    action: "completed",
    reason: "確認入帳",
  });
});
it("blocks a missing destination but still allows a reasoned rejection", async () => {
  const { click, user, patch, confirm } = setup("withdrawal", "pending", false);
  await click("審核");
  expect(await screen.findByText("開始付款")).toBeDisabled();
  expect(screen.getByText("拒絕申請")).toBeDisabled();
  await user.type(screen.getByLabelText(/審核說明/), "請補齊帳戶");
  await click("拒絕申請");
  await confirm();
  expect(patch).toHaveBeenCalledWith({
    action: "rejected",
    reason: "請補齊帳戶",
  });
});
it("locks amounts against the inspected destination and never completes in one step", async () => {
  const { user, click, confirm, patch, row } = setup("withdrawal");
  expect(validAmounts({ ...row, coins: "100" }, "90", "11")).toBe(false);
  await click("審核");
  await screen.findByText(/0012300/);
  expect(screen.getByText("預計匯款")).toBeInTheDocument();
  expect(screen.getByText("NT$ 110")).toBeInTheDocument();
  expect(screen.getByText("提交申請")).toBeInTheDocument();
  const cash = screen.getByLabelText(/核定現金/);
  await user.clear(cash);
  await user.type(cash, "90");
  expect(screen.getByText("NT$ 100")).toBeInTheDocument();
  await click("開始付款");
  await confirm();
  expect(patch).toHaveBeenCalledWith({
    action: "processing",
    bankVersion: "v1",
    cash: "90",
    coins: "100",
    reason: "開始付款",
  });
});
it("resumes processing without submitting new amounts", async () => {
  const { click, confirm, patch } = setup("withdrawal", "processing");
  await click("查看詳情");
  await screen.findByText(/0012300/);
  expect(screen.queryByText("拒絕申請")).toBeNull();
  await click("確認付款完成");
  await confirm();
  expect(patch).toHaveBeenCalledWith({
    action: "completed",
    reason: "確認付款完成",
  });
});

it("identifies a simulated payout before submission", async () => {
  const { click, confirm, patch } = setup("withdrawal", "pending", true, true);
  await click("審核");
  await screen.findByText(/不會實際轉帳/);
  await click("開始模擬匯款");
  await confirm();
  expect(patch).toHaveBeenCalledWith(expect.objectContaining({
    action: "processing", bankVersion: "v1", reason: "開始模擬匯款",
  }));
});

it("leaves simulated payments to the worker", async () => {
  const { click } = setup("withdrawal", "processing", true, true);
  await click("查看詳情");
  await screen.findByText(/系統將自動結案/);
  expect(screen.queryByText("確認付款完成")).toBeNull();
});

it("filters withdrawals by wallet and clears the filter with 全部錢包", async () => {
  const { user, click, mock } = setup("withdrawal");
  await chooseOption(user, screen.getByLabelText("錢包"), "收益錢包");
  await click("查詢");
  await waitFor(() => expect(mock.mock.calls.at(-1)?.[0]).toContain("wallet=revenue"));
  await chooseOption(user, screen.getByLabelText("錢包"), "全部錢包");
  await click("查詢");
  await waitFor(() => expect(mock.mock.calls.at(-1)?.[0]).not.toContain("wallet="));
});
