import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { api } from "@/lib/api";
import { BuyerTransfersPage } from "@/pages/buyer-transfers";

afterEach(() => vi.restoreAllMocks());

async function openPair(status: "review" | "paid", peerStatus: "review" | "paid") {
  const user = userEvent.setup();
  const row = {
    id: "main", kind: "atm", amount: 100, method: "credit", status,
    history: [{ status, at: "2027-01-01T00:00:00Z", route: "sandbox" }],
    split: { peerId: "extra", total: 120, bankAmount: 20, peerStatus, peerMethod: "bank" },
  };
  vi.spyOn(api, "request").mockResolvedValue({ items: [row], hasMore: false });
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <BuyerTransfersPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  await user.click(await screen.findByRole("button", { name: status === "review" ? "審核" : "詳情" }));
  return within(await screen.findByRole("dialog"));
}

it("shows the bank amount and prevents rejection after the bank paid", async () => {
  const dialog = await openPair("review", "paid");
  expect(dialog.getByText(/另一筆為額外補償/)).toHaveTextContent("NT$ 20 · 已付款");
  expect(dialog.queryByRole("button", { name: /駁回/ })).toBeNull();
  expect(dialog.getByRole("button", { name: "核准原卡刷退" })).toBeEnabled();
});

it("waits for the linked payment without offering reconciliation", async () => {
  const dialog = await openPair("paid", "review");
  expect(dialog.getByText(/已付款，待另一筆付款/)).toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: /補帳/ })).toBeNull();
});
