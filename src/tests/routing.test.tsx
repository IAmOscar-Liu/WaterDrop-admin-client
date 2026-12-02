import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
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
  it("shows only the two requested sidebar pages for an admin", () => {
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
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<ProtectedLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["儀表板", "用戶同意書管理"],
    );
    expect(screen.getByRole("link", { name: "儀表板" })).toHaveAttribute(
      "aria-current",
      "page",
    );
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
