import { chooseOption } from "./choose-option";
import { afterEach, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { HomeDispatch, type Dispatch } from "@/components/home-dispatch";

afterEach(() => { vi.restoreAllMocks(); });

function setup(status: string, dispatch?: Dispatch, paid = true) {
  const request = vi.spyOn(api, "request").mockResolvedValue({});
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HomeDispatch paid={paid} delivery={{
        id: "d1", merchantTradeNo: "platform", status, metadata: { dispatch },
      }} />
    </QueryClientProvider>,
  );
  return { request, user: userEvent.setup() };
}

it("requires carrier details and preserves tracking zeros", async () => {
  const { request, user } = setup("pending");
  expect(screen.queryByText("確認已送達")).not.toBeInTheDocument();
  await user.click(screen.getByText("登記出貨"));
  const submit = screen.getByRole("button", { name: "確認出貨" });
  await user.type(screen.getByLabelText("物流商"), "黑貓");
  expect(submit).toBeDisabled();
  await user.type(screen.getByLabelText("物流單號"), "001234");
  await user.click(submit);
  await waitFor(() => expect(request).toHaveBeenCalledWith("/api/admin/delivery/d1", {
    method: "PUT", body: JSON.stringify({ status: "shipped", metadata: {
      dispatch: { method: "carrier", carrier: "黑貓", trackingNumber: "001234" },
    } }),
  }));
});

it("requires a buyer-visible note for a personal delivery", async () => {
  const { request, user } = setup("shipped", { method: "self" });
  await user.click(screen.getByText("確認已送達"));
  const submit = within(screen.getByRole("dialog")).getByRole("button", { name: "確認已送達" });
  expect(submit).toBeDisabled();
  await user.type(screen.getByLabelText("親送備註（買家可見）"), "管理室簽收");
  await user.click(submit);
  await waitFor(() => expect(request).toHaveBeenCalledWith("/api/admin/delivery/d1", {
    method: "PUT", body: JSON.stringify({ status: "delivered", metadata: {
      dispatch: { method: "self", note: "管理室簽收" },
    } }),
  }));
});

it("requires backfill for a legacy shipment", () => {
  setup("shipped");
  expect(screen.getByText("補登出貨資料")).toBeInTheDocument();
  expect(screen.queryByText("確認已送達")).not.toBeInTheDocument();
});

it.each([["pending", false], ["delivered", true]] as const)("hides actions on %s when paid is %s", (status, paid) => {
  setup(status, undefined, paid);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("switches the shipping method to personal delivery without carrier fields", async () => {
  const { user, request } = setup("pending");
  await user.click(screen.getByText("登記出貨"));
  await chooseOption(user, screen.getByLabelText("配送方式"), "賣家親送");
  expect(screen.queryByLabelText("物流單號")).toBeNull();
  await user.click(screen.getByRole("button", { name: "確認出貨" }));
  await waitFor(() => expect(request).toHaveBeenCalledWith("/api/admin/delivery/d1", {
    method: "PUT", body: JSON.stringify({ status: "shipped", metadata: { dispatch: { method: "self" } } }),
  }));
});
