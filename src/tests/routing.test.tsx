import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { useAuth } from "@/auth/auth";
import { LoginPage } from "@/pages/login";
import { DashboardPage } from "@/pages/dashboard";
import { ProtectedLayout } from "@/components/layout";
vi.mock("@/auth/auth", () => ({ useAuth: vi.fn() }));
const login = vi.fn();
const logout = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    ready: true,
    user: null,
    login,
    logout,
  });
});
describe("admin navigation", () => {
  it("redirects an anonymous visitor to login", async () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<ProtectedLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
          </Route>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: "管理員登入" }),
    ).toBeInTheDocument();
  });
  it("redirects to the empty dashboard after a successful admin login", async () => {
    login.mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("電子郵件"), "admin@example.test");
    await user.type(
      screen.getByLabelText("密碼", { exact: true }),
      "Password123!",
    );
    await user.click(screen.getByRole("button", { name: "登入後台" }));
    expect(
      await screen.findByRole("heading", { name: "儀表板" }),
    ).toBeInTheDocument();
    expect(login).toHaveBeenCalledWith("admin@example.test", "Password123!");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
  it("shows the management pages for a platform admin", async () => {
    const client = new QueryClient();
    const request = vi
      .spyOn(api, "request")
      .mockImplementation(async (path) => {
        if (path.endsWith("/events")) throw Error("offline");
        return { totalUnread: path.includes("seller-support") ? 3 : 105 };
      });
    vi.mocked(useAuth).mockReturnValue({
      ready: true,
      user: {
        id: "admin",
        name: "管理員",
        email: "admin@example.test",
        role: "admin",
        status: "active",
      },
      login,
      logout,
    });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route element={<ProtectedLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["儀表板", "用戶同意書管理", "商品分類", "賣家管理", "訂單管理", "水滴客服", "賣家客服", "物流異常", "付款異常", "轉帳管理", "入金管理", "出金管理", "系統維護"],
    );
    expect(screen.getByRole("link", { name: "儀表板" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const badge = await screen.findAllByLabelText("105 則未讀訊息");
    expect(badge).toHaveLength(1);
    expect(screen.getByText("客服管理")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /賣家客服/ })).toHaveAttribute("href", "/seller-support");
    expect(await screen.findByLabelText("3 則未讀訊息")).toBeInTheDocument();
    expect(screen.getByLabelText("108 則未讀訊息")).toBeInTheDocument();
    expect(badge[0]).toHaveTextContent("99+");
    expect(request).toHaveBeenCalledWith(
      "/api/admin/chatroom/sync/support-unread",
      expect.anything(),
    );
    client.setQueryData(["support", "unread"], { totalUnread: 0 });
    await waitFor(() => expect(screen.queryAllByText("99+")).toHaveLength(0));
    request.mockRestore();
  });
  it("blocks a seller at the protected layout as well as at the API", () => {
    vi.mocked(useAuth).mockReturnValue({
      ready: true,
      user: {
        id: "seller",
        name: "賣家",
        email: "seller@example.test",
        role: "seller",
        status: "active",
      },
      login,
      logout,
    });
    render(
      <MemoryRouter initialEntries={["/consents"]}>
        <Routes>
          <Route element={<ProtectedLayout />}>
            <Route path="/consents" element={<p>Private</p>} />
          </Route>
          <Route path="/login" element={<p>Login required</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Login required")).toBeInTheDocument();
    expect(screen.queryByText("Private")).not.toBeInTheDocument();
  });
});
