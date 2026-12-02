import { describe, it, expect, vi } from "vitest";
import { ApiClient } from "@/lib/api";
import type { Account } from "@/lib/types";
const admin: Account = {
  id: "admin",
  name: "管理員",
  email: "admin@example.test",
  role: "admin",
  status: "active",
};
const ok = (data: unknown) => Response.json({ success: true, data });

describe("admin sessions", () => {
  it("uses admin-only login and sends the in-memory bearer token", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ token: "access", user: admin }))
      .mockResolvedValueOnce(ok({ policyRevision: 1 }));
    const client = new ApiClient(fetcher);
    expect(await client.login(admin.email, "password")).toEqual(admin);
    expect(fetcher.mock.calls[0][0]).toBe("/api/admin/account/admin-login");
    await client.request("/api/admin/user-consent");
    const options = fetcher.mock.calls[1][1]!;
    expect(new Headers(options.headers).get("Authorization")).toBe(
      "Bearer access",
    );
    expect(options.credentials).toBe("same-origin");
    expect(localStorage.length).toBe(0);
  });
  it.each(["seller", "employee"] as const)(
    "rejects a %s even if login unexpectedly succeeds",
    async (role) => {
      const client = new ApiClient(
        vi
          .fn<typeof fetch>()
          .mockResolvedValue(ok({ token: "access", user: { ...admin, role } })),
      );
      await expect(client.login(admin.email, "password")).rejects.toMatchObject(
        { status: 403, code: "ADMIN_ROLE_REQUIRED" },
      );
    },
  );
  it("refreshes concurrent expired requests once, then retries with the new token", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (path, options) => {
        if (path === "/api/admin/account/refresh-token")
          return ok({ token: "fresh" });
        if (path === "/api/admin/account/me") return ok(admin);
        if (new Headers(options?.headers).get("Authorization") === "Bearer old")
          return Response.json({ success: false }, { status: 401 });
        return ok("result");
      });
    const client = new ApiClient(fetcher);
    client.establish("old", admin);
    expect(
      await Promise.all([client.request("/one"), client.request("/two")]),
    ).toEqual(["result", "result"]);
    expect(
      fetcher.mock.calls.filter(
        ([path]) => path === "/api/admin/account/refresh-token",
      ),
    ).toHaveLength(1);
  });
  it("does not restore a session after logout/session replacement", async () => {
    let resolve!: (response: Response) => void;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(
        new Promise<Response>((r) => {
          resolve = r;
        }),
      )
      .mockResolvedValueOnce(ok(admin));
    const client = new ApiClient(fetcher);
    const refreshed = vi.fn();
    client.onRefreshed = refreshed;
    const pending = client.refresh();
    client.beginSession();
    resolve(ok({ token: "stale" }));
    await expect(pending).rejects.toMatchObject({ status: 401 });
    expect(refreshed).not.toHaveBeenCalled();
  });
  it("expires the session when refresh discovers a changed role", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ token: "fresh" }))
      .mockResolvedValueOnce(ok({ ...admin, role: "seller" }));
    const client = new ApiClient(fetcher);
    const expired = vi.fn();
    client.onExpired = expired;
    await expect(client.refresh()).rejects.toMatchObject({ status: 403 });
    expect(expired).toHaveBeenCalledOnce();
  });
  it("leaves multipart Content-Type to the browser", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({}));
    const body = new FormData();
    body.set("file", new File(["html"], "consent.html"));
    await new ApiClient(fetcher).request("/upload", { method: "POST", body });
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).has("Content-Type"),
    ).toBe(false);
  });
});
