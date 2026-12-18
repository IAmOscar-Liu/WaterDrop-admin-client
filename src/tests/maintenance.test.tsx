import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MaintenancePage } from "@/pages/maintenance";
import { api } from "@/lib/api";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(extra = {}) {
  const request = vi.spyOn(api, "request").mockResolvedValue({
    revision: "original",
    environment: "development",
    state: "normal",
    serverTime: "2026-12-18T15:15:00Z",
    audience: "all",
    pending: 0,
    ...extra,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MaintenancePage />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), request };
}

describe("系統維護", () => {
  it.each([false, true])(
    "schedules in Taiwan time with explicit notification choice %s",
    async (notify) => {
      const { user, request } = setup();
      await user.click(await screen.findByRole("button", { name: "排定維護" }));
      const checkbox = screen.getByRole("checkbox", { name: /全部 App 用戶/ });
      expect(checkbox).not.toBeChecked();
      expect(screen.getByLabelText(/開始時間/)).toHaveValue("2026-12-19T00:15");
      if (notify) await user.click(checkbox);
      await user.click(screen.getByRole("button", { name: /^確認/ }));
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith("/api/admin/maintenance", {
          method: "POST",
          body: JSON.stringify({
            action: "schedule",
            revision: "original",
            estimatedEndAt: "2026-12-19T00:45:00+08:00",
            startsAt: "2026-12-19T00:15:00+08:00",
            notify,
          }),
        }),
      );
    },
  );
  it.each([
    ["立即維護", "start", "2026-12-18T23:45:00+08:00"],
    ["延長維護", "extend", "2026-12-19T00:30:00+08:00"],
  ])("includes seconds for %s", async (label, action, estimatedEndAt) => {
    const { user, request } = setup(
      action === "extend"
        ? { state: "active", estimatedEndAt: "2026-12-18T16:00:00Z" }
        : {},
    );
    await user.click(await screen.findByRole("button", { name: label }));
    await user.click(screen.getByRole("button", { name: /^確認/ }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith("/api/admin/maintenance", {
        method: "POST",
        body: JSON.stringify({ action, revision: "original", estimatedEndAt }),
      }),
    );
  });
  it("does not start when the confirmation is dismissed", async () => {
    const { user, request } = setup();
    await user.click(await screen.findByRole("button", { name: "立即維護" }));
    await user.click(screen.getByRole("button", { name: "返回" }));
    expect(request.mock.calls.some(([, opts]) => opts?.method === "POST")).toBe(
      false,
    );
  });
  it.each([
    [false, 0, true],
    [true, 1, true],
    [true, 0, false],
  ])(
    "checks recovery %s and pending %s before reopening",
    async (reconciled, pending, disabled) => {
      setup({ state: "active", recovering: true, reconciled, pending });
      const button = await screen.findByRole("button", { name: "重新開放" });
      expect(button.hasAttribute("disabled")).toBe(disabled);
    },
  );
});
