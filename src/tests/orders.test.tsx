import { MediaVideo } from "@/components/media-fallback";
import { MemoryRouter, useLocation } from "react-router-dom";
function Location() {
  return <output data-testid="location">{useLocation().search}</output>;
}
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { OrdersPage } from "@/pages/orders";

it("looks up an order, shows its deliveries and clears filters", async () => {
  const user = userEvent.setup();
  const order = {
    id: "order-id",
    merchantTradeNo: "ABC123",
    orderStatus: "paid",
    orderPayment: "ATM",
    items: [
      {
        id: "item",
        productId: "product-id",
        variantImage: "bad.png",
        product: { images: ["bad.png", "fallback.png", "fallback.png"] },
        productNameAtSale: "測試商品",
        quantity: 2,
        refundItems: [{ id: "refund", status: "completed" }],
        unitPriceAtSale: 50,
      },
    ],
    deliveries: ["UNIMARTC2C", "FAMIC2C", "HILIFEC2C"].map(
      (LogisticsSubType, i) => ({
        id: String(i),
        merchantTradeNo: "SHIP" + (123 + i),
        status: "shipped",
        LogisticsSubType,
      }),
    ),
    totalAmount: 100,
    subTotal: 100,
  };
  const request = vi
    .spyOn(api, "request")
    .mockImplementation(async (path) =>
      path.includes("/list")
        ? { orders: [order], total: 1, totalPages: 1 }
        : path.includes("/product/")
          ? { id: "product-id", name: "目前商品", variants: [], images: [] }
          : order,
    );
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Location />
          <OrdersPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText("ABC123");
    expect(screen.getByTestId("location").textContent).toBe("?status=paid");
    expect(request.mock.calls[0][0]).toContain("status=paid");
    await user.type(screen.getByLabelText("訂單或物流單號"), "SHIP");
    await user.selectOptions(screen.getByLabelText("訂單狀態"), "pending");
    await user.type(screen.getByLabelText("下單起日"), "2026-12-30");
    await user.click(screen.getByRole("button", { name: "查詢" }));
    const params = new URL(request.mock.calls.at(-1)![0], "http://localhost")
      .searchParams;
    expect(params.get("merchantTradeNo")).toBe("SHIP");
    expect(params.get("status")).toBe("pending");
    expect(params.get("startDate")).toBe("2026-12-30T00:00:00+08:00");
    await user.click(await screen.findByText("查看詳情"));
    await screen.findByText(/SHIP123/);
    for (const store of ["7-11", "全家", "萊爾富"])
      expect(screen.getByText(store + " 超商取貨")).toBeInTheDocument();
    expect(request.mock.calls.at(-1)![0]).toBe("/api/admin/order/order-id");
    await user.click(screen.getByRole("button", { name: "複製訂單編號" }));
    expect(await navigator.clipboard.readText()).toBe("ABC123");
    expect(screen.getByText("已複製")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "複製訂單 ID" }));
    expect(await navigator.clipboard.readText()).toBe("order-id");
    expect(screen.getByText("退款 · 已完成")).toBeInTheDocument();
    expect(screen.getByText("數量：2")).toBeInTheDocument();
    const image = screen.getByRole("dialog").querySelector("img")!;
    fireEvent.error(image);
    const fallback = screen.getByRole("dialog").querySelector("img")!;
    expect(fallback.getAttribute("src")).toBe("fallback.png");
    fireEvent.error(fallback);
    expect(screen.getByRole("dialog").querySelector("img")).toHaveAttribute(
      "src",
      "/fallback/photo_not_found.jpg",
    );
    await user.click(screen.getByRole("link", { name: "測試商品" }));
    await screen.findByText("目前商品");
    expect(screen.getByTestId("location").textContent).toContain(
      "productId=product-id",
    );
    await user.keyboard("{Escape}");
    await screen.findByText(/SHIP123/);
    await user.keyboard("{Escape}");
    expect(screen.getByTestId("location").textContent).toContain(
      "status=pending",
    );
    await user.click(screen.getByText("清除"));
    expect(request.mock.calls.at(-1)![0]).not.toContain("merchantTradeNo");
  } finally {
    request.mockRestore();
  }
});

it("replaces a broken video once and identifies it as a placeholder", () => {
  const { container } = render(
    <MediaVideo src="https://example.org/missing.mp4" />,
  );
  const video = container.querySelector("video")!;
  fireEvent.error(video);
  expect(video).toHaveAttribute("src", "/fallback/video.mp4");
  expect(screen.getByText(/替代影片/)).toBeInTheDocument();
  fireEvent.error(video);
  expect(video).toHaveAttribute("src", "/fallback/video.mp4");
});
