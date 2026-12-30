import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConsentPage } from "@/pages/consents";
import { consentApi, ApiError } from "@/lib/api";
import type { ConsentPolicy, ConsentVersion } from "@/lib/types";
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  consentApi: {
    policy: vi.fn(),
    versions: vi.fn(),
    preview: vi.fn(),
    publish: vi.fn(),
    enforcement: vi.fn(),
    upload: vi.fn(),
  },
}));
const draft: ConsentVersion = {
  id: "draft",
  policyKey: "user-consent",
  version: "v2",
  title: "新版條款",
  locale: "zh-TW",
  documentUrl: null,
  documentSha256: "hash",
  byteSize: 100,
  createdAt: "2026-12-02T00:00:00Z",
  publishedAt: null,
};
const current: ConsentVersion = {
  ...draft,
  id: "current",
  version: "v1",
  publishedAt: "2026-12-01T00:00:00Z",
};
const policy: ConsentPolicy = {
  policyRevision: 4,
  enforcementEnabled: true,
  currentVersion: current,
};
function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ConsentPage />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(consentApi.policy).mockResolvedValue(policy);
  vi.mocked(consentApi.versions).mockResolvedValue({
    versions: [draft, current],
    page: 1,
    limit: 10,
    total: 2,
    totalPages: 1,
  });
  vi.mocked(consentApi.preview).mockResolvedValue(
    "<!doctype html><html><body><p>同意書內容</p></body></html>",
  );
});
describe("consent management", () => {
  it("downloads the active consent and selected draft as versioned HTML", async () => {
    const createObjectURL = vi.fn(() => "blob:test");
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = vi.fn();
      },
    );
    const names: string[] = [];
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
    try {
      const user = mount();
      for (const [label, version] of [
        ["下載目前生效版本 v1", current],
        ["下載版本 v2", draft],
      ] as const) {
        await user.click(await screen.findByRole("button", { name: label }));
        await waitFor(() =>
          expect(names).toContain(`user-consent-${version.version}.html`),
        );
        expect(consentApi.preview).toHaveBeenLastCalledWith(version.id);
        expect(createObjectURL).toHaveBeenCalledWith(
          expect.objectContaining({ type: "text/html;charset=utf-8" }),
        );
      }
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it("previews authenticated HTML in a sandbox without script permission", async () => {
    const user = mount();
    await user.click(
      await screen.findByRole("button", { name: "預覽版本 v2" }),
    );
    const frame = await screen.findByTitle("版本 v2 預覽");
    expect(frame).toHaveAttribute("sandbox", "");
    expect(frame).toHaveAttribute(
      "srcdoc",
      expect.stringContaining("同意書內容"),
    );
    expect(consentApi.preview).toHaveBeenCalledWith(
      "draft",
      expect.any(AbortSignal),
    );
    expect(consentApi.publish).not.toHaveBeenCalled();
  });
  it("requires explicit confirmation and submits the captured policy revision", async () => {
    vi.mocked(consentApi.publish).mockResolvedValue({
      ...policy,
      policyRevision: 5,
      currentVersion: { ...draft, publishedAt: "2026-12-02T01:00:00Z" },
    });
    const user = mount();
    await user.click(
      await screen.findByRole("button", { name: "發布版本 v2" }),
    );
    expect(screen.getByRole("button", { name: "確認發布" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "確認發布" }));
    await waitFor(() =>
      expect(consentApi.publish).toHaveBeenCalledWith("draft", 4),
    );
    expect(await screen.findByText("版本 v2 已正式發布。")).toBeInTheDocument();
  });
  it("confirms enforcement changes before sending them", async () => {
    vi.mocked(consentApi.enforcement).mockResolvedValue({
      ...policy,
      enforcementEnabled: false,
      policyRevision: 5,
    });
    const user = mount();
    await user.click(
      await screen.findByRole("button", { name: "停用強制同意" }),
    );
    expect(consentApi.enforcement).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "確認停用" }));
    await waitFor(() =>
      expect(consentApi.enforcement).toHaveBeenCalledWith(false, 4),
    );
  });
  it("refreshes and requires a new confirmation after a concurrent policy update", async () => {
    vi.mocked(consentApi.publish).mockRejectedValue(
      new ApiError(409, "CONSENT_POLICY_CHANGED"),
    );
    const user = mount();
    await user.click(
      await screen.findByRole("button", { name: "發布版本 v2" }),
    );
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "確認發布" }));
    expect(
      await screen.findByText(
        "政策已由其他管理員更新，請重新載入後再確認操作。",
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(consentApi.publish).toHaveBeenCalledTimes(1);
    expect(consentApi.policy).toHaveBeenCalledTimes(2);
  });
  it("filters drafts and does not expose publish on published rows", async () => {
    const user = mount();
    await screen.findByRole("button", { name: "發布版本 v2" });
    expect(
      screen.queryByRole("button", { name: "發布版本 v1" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "草稿" }));
    await waitFor(() =>
      expect(consentApi.versions).toHaveBeenLastCalledWith(
        1,
        "draft",
        expect.any(AbortSignal),
        20,
      ),
    );
  });
  it("blocks scripts before upload and saves valid HTML as a draft only", async () => {
    vi.mocked(consentApi.upload).mockResolvedValue(draft);
    const user = mount();
    await user.click(await screen.findByRole("button", { name: "上傳新版本" }));
    await user.type(screen.getByLabelText(/版本編號/), "v2");
    const bad = new File(["html"], "bad.html", { type: "text/html" });
    Object.defineProperty(bad, "arrayBuffer", {
      value: async () =>
        new TextEncoder().encode(
          "<html><body><script>alert(1)</script></body></html>",
        ).buffer,
    });
    await user.upload(screen.getByLabelText(/匯入 HTML 檔案/), bad);
    await user.click(screen.getByRole("button", { name: "儲存草稿並預覽" }));
    expect(
      await screen.findByText(
        "HTML 僅需文字與 CSS，請移除 JavaScript 後再上傳。",
      ),
    ).toBeInTheDocument();
    expect(consentApi.upload).not.toHaveBeenCalled();
    const good = new File(["html"], "consent.html", { type: "text/html" });
    Object.defineProperty(good, "arrayBuffer", {
      value: async () =>
        new TextEncoder().encode("<html><body><p>條款</p></body></html>")
          .buffer,
    });
    await user.upload(screen.getByLabelText(/匯入 HTML 檔案/), good);
    await user.click(screen.getByRole("button", { name: "儲存草稿並預覽" }));
    expect(
      await screen.findByRole("heading", { name: "同意書預覽" }),
    ).toBeInTheDocument();
    const saved = vi.mocked(consentApi.upload).mock.calls[0][0];
    expect(saved.name).toBe("consent.html");
    expect(await readFile(saved)).toBe("<html><body><p>條款</p></body></html>");
    expect(consentApi.upload).toHaveBeenCalledWith(saved, "v2", "新版條款");
    expect(consentApi.publish).not.toHaveBeenCalled();
  });
  it("creates a draft from manually pasted HTML without a file", async () => {
    vi.mocked(consentApi.upload).mockResolvedValue(draft);
    const user = mount();
    await user.click(await screen.findByRole("button", { name: "上傳新版本" }));
    await user.type(screen.getByLabelText(/版本編號/), "v2");
    const html =
      "<html><head><style>p { color: navy; }</style></head><body><p>手動條款</p></body></html>";
    fireEvent.change(screen.getByLabelText(/HTML 內容/), {
      target: { value: html },
    });
    await user.click(screen.getByRole("button", { name: "儲存草稿並預覽" }));
    await screen.findByRole("heading", { name: "同意書預覽" });
    const file = vi.mocked(consentApi.upload).mock.calls[0][0];
    expect(file.name).toBe("user-consent.html");
    expect(file.type).toBe("text/html");
    expect(await readFile(file)).toBe(html);
    expect(consentApi.publish).not.toHaveBeenCalled();
  });
  it("uploads the edited content instead of the original imported file", async () => {
    vi.mocked(consentApi.upload).mockResolvedValue(draft);
    const user = mount();
    await user.click(await screen.findByRole("button", { name: "上傳新版本" }));
    await user.type(screen.getByLabelText(/版本編號/), "v2");
    const original = "<html><body>原文</body></html>";
    const file = new File([original], "terms.html", { type: "text/html" });
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => new TextEncoder().encode(original).buffer,
    });
    await user.upload(screen.getByLabelText(/匯入 HTML 檔案/), file);
    await waitFor(() =>
      expect(screen.getByLabelText(/HTML 內容/)).toHaveValue(original),
    );
    const edited = "<html><body>修改後的條款</body></html>";
    fireEvent.change(screen.getByLabelText(/HTML 內容/), {
      target: { value: edited },
    });
    await user.click(screen.getByRole("button", { name: "儲存草稿並預覽" }));
    await screen.findByRole("heading", { name: "同意書預覽" });
    expect(await readFile(vi.mocked(consentApi.upload).mock.calls[0][0])).toBe(
      edited,
    );
  });
  it("validates manually edited HTML, including the UTF-8 byte limit", async () => {
    const user = mount();
    await user.click(await screen.findByRole("button", { name: "上傳新版本" }));
    await user.type(screen.getByLabelText(/版本編號/), "v2");
    const content = screen.getByLabelText(/HTML 內容/);
    const submit = screen.getByRole("button", { name: "儲存草稿並預覽" });
    expect(submit).toBeDisabled();
    fireEvent.change(content, { target: { value: "<p>只有片段</p>" } });
    await user.click(submit);
    expect(
      await screen.findByText(
        "請輸入完整的 HTML 文件（含 html 與 body 標籤）。",
      ),
    ).toBeInTheDocument();
    fireEvent.change(content, {
      target: { value: '<html><body onclick="alert(1)">條款</body></html>' },
    });
    await user.click(submit);
    expect(
      await screen.findByText(
        "HTML 僅需文字與 CSS，請移除 JavaScript 後再上傳。",
      ),
    ).toBeInTheDocument();
    fireEvent.change(content, {
      target: {
        value: "<html><body>" + "條".repeat(710000) + "</body></html>",
      },
    });
    await user.click(submit);
    expect(
      await screen.findByText("HTML 內容不可超過 2 MiB。"),
    ).toBeInTheDocument();
    expect(consentApi.upload).not.toHaveBeenCalled();
  });
  it("shows actionable errors when the API is unavailable", async () => {
    vi.mocked(consentApi.policy).mockRejectedValue(
      new ApiError(0, "NETWORK_ERROR"),
    );
    mount();
    expect(
      await screen.findByText("無法連線至伺服器，請檢查網路後重試。"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "上傳新版本" })[0],
    ).toBeDisabled();
  });
});

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}
