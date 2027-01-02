import { expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { thresholdLabel } from "@/lib/shipping-threshold";
import { OrdersPage } from "@/pages/orders";

it.each([
  ["ambient", "pending", "訂單處理中(賣家已收到訂單資料)"],
  ["refrigerated", "shipped", "賣家已出貨，配送中"],
  ["ambient", "delivered", "商品已送達"],
  ["virtual", "delivered", "虛擬商品已交付"],
])("keeps %s %s read-only and shows platform progress", async (temperature, status, message) => {
  const user = userEvent.setup();
  const dispatch = status === "shipped"
    ? { method: "carrier", carrier: "黑貓", trackingNumber: "00123" }
    : status === "delivered" ? { method: "self", note: "本人簽收" } : undefined;
  const order = {
    id: "order-id", merchantTradeNo: "ABC123", orderStatus: "paid", orderPayment: "ATM",
    shippingInfo: { nonCvsPickupGroup: [{ products: [{ variantId: "v" }], freeShippingThreshold: 100 }] },
    items: [{ productVariantId: "v", id: "item", deliveryId: "1", quantity: 1, productNameAtSale: "商品",
      unitPriceAtSale: 100, seller: { id: "store", name: "測試店" } }],
    deliveries: [{ id: "1", status, merchantTradeNo: "SHIP1", RtnMsg: status === "delivered" ? "訂單已完成交付" : null,
      LogisticsType: temperature === "virtual" ? "virtual" : "home_delivery",
      fee: 60, feeDeduction: status === "shipped" ? 60 : 0,
      metadata: { temperature, dispatch }, freight: [{ id: "f", paid: status === "shipped" ? "0" : "60", state: "open" }] }],
    totalAmount: status === "shipped" ? 100 : 160, subTotal: 100,
  };
  const request = vi.spyOn(api, "request").mockImplementation(async path =>
    path.includes("/list") ? { orders: [order], counts: { all: 1, paid: 1 }, total: 1, totalPages: 1 } : order);
  try {
    render(<QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/orders?orderId=order-id"]}><OrdersPage /></MemoryRouter>
    </QueryClientProvider>);
    const dialog = within(await screen.findByRole("dialog", { name: "訂單詳情" }));
    const view = await dialog.findByRole("button", { name: /查看商品/ });
    expect(dialog.queryByText(/登記出貨|補登出貨資料|確認已送達/)).toBeNull();
    if (temperature === "virtual") {
      expect(dialog.queryByText("原運費實收")).toBeNull();
    } else {
      expect(dialog.getByText("原運費實收").parentElement).toHaveTextContent(status === "shipped" ? "NT$ 0" : "NT$ 60");
      if (status === "shipped") expect(dialog.getByText("運費減免(滿 NT$ 100 免運)").parentElement).toHaveTextContent("− NT$ 60");
      else expect(dialog.queryByText(/滿 NT/)).toBeNull();
      if (status === "shipped") expect(dialog.getByText(/黑貓 · 物流單號 00123/)).toBeVisible();
      if (status === "delivered") expect(dialog.getByText(/賣家親送 · 本人簽收/)).toBeVisible();
    }
    await user.click(view);
    const items = await screen.findByRole("dialog", { name: "運單商品" });
    expect(items).toHaveTextContent(status === "delivered" ? "訂單已完成交付" : message);
    expect(items).not.toHaveTextContent("綠界回訊");
  } finally {
    request.mockRestore();
  }
});

it("uses only the matching CVS snapshot and keeps legacy discounts unlabeled", () => {
  const parcel = { LogisticsType: "CVS", fee: 69, feeDeduction: 69 };
  const items = [{ productVariantId: "toothbrush" }];
  const info = { cvsPickupGroup: [
    { products: [{ variantId: "unrelated" }], freeShippingThreshold: 199 },
    { products: [{ variantId: "toothbrush" }], freeShippingThreshold: 900 },
  ] };
  expect(thresholdLabel(info, parcel, items)).toBe("運費減免(滿 NT$ 900 免運)");
  expect(thresholdLabel(undefined, parcel, items)).toBeUndefined();
  expect(thresholdLabel(info, { ...parcel, feeDeduction: 20 }, items)).toBeUndefined();
});
