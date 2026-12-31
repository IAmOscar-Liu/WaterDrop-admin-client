import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SupportPage } from "@/pages/support";
import { api, ApiError } from "@/lib/api";
import {
  canChange,
  checkFiles,
  listen,
  root,
  type Message,
} from "@/lib/support";

const message: Message = {
  id: "m",
  version: 3,
  createdAt: "2026-02-13T00:00:00Z",
  senderType: "admin",
  content: "原訊息",
  isOwn: true,
  isDeleted: false,
  isEdited: false,
  isRead: true,
  mutationWindowMinutes: null,
};
const room = {
  id: "room",
  user: { id: "u", email: "test@example.test", name: "小明" },
  totalUnread: 1,
  lastMessage: message,
  lastActivityAt: message.createdAt,
};
const path = root + "/sync/message/room";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
async function setup(messages = [message], fail = false, seller = false) {
  const user = userEvent.setup();
  const request = vi
    .spyOn(api, "request")
    .mockImplementation(async (url, opts) => {
      if (url === root + "/events") throw Error("offline");
      if (url === "/api/admin/seller-support/list?limit=50&page=1" || url === root + "/sync/list?supportOnly=true&limit=50&page=1")
        return { rooms: [room], total: 1, page: 1, totalPages: 1 };
      if (url.startsWith("/api/admin/seller-support/history/") || url.startsWith(root + "/sync/history/")) return { messages };
      if (fail && opts?.method === "POST") {
        fail = false;
        throw new ApiError(0, "NETWORK_ERROR");
      }
      return message;
    });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter><SupportPage seller={seller} /></MemoryRouter>
    </QueryClientProvider>,
  );
  await user.click(await screen.findByText("小明"));
  await screen.findByRole("button", { name: "回覆" });
  return { user, request, input: screen.getByLabelText("輸入訊息") };
}
it("starts a seller conversation only when the admin sends the first message", async () => {
  const user = userEvent.setup();
  const base = "/api/admin/seller-support";
  const recipient = { id: "new-shop", name: "新店家", email: "shop@example.test" };
  const request = vi.spyOn(api, "request").mockImplementation(async (url) => {
    if (url.startsWith(base + "/list")) return { rooms: [], total: 0, page: 1, totalPages: 0 };
    if (url.startsWith(base + "/sellers?")) {
      const search = new URL(url, "https://example.test").searchParams.get("search");
      return { sellers: search === "shop" ? [recipient] : [], hasMore: false };
    }
    if (url.startsWith(base + "/history/new-shop?")) return { messages: [] };
    return message;
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><SupportPage seller /></MemoryRouter>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "發起對話" }));
  await user.type(screen.getByLabelText("搜尋賣家店名或信箱"), "shop");
  await user.click(await screen.findByRole("button", { name: /新店家/ }));
  await screen.findByText(/尚無訊息/);
  expect(request.mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
  await user.type(screen.getByLabelText("輸入訊息"), "您好{Enter}");
  await waitFor(() => expect(request).toHaveBeenCalledWith(
    base + "/message/new-shop", expect.objectContaining({ method: "POST" }),
  ));
});

it("keeps seller replies and read receipts separate from buyer support", async () => {
  const { user, request, input } = await setup([
    { ...message, senderType: "seller", isOwn: false, isRead: false },
  ], false, true);
  const target = "/api/admin/seller-support/message/room";
  await waitFor(() => expect(request).toHaveBeenCalledWith(target + "/read", {
    method: "PUT", body: JSON.stringify({ throughMessageId: "m" }),
  }));
  await user.type(input, "您好{Enter}");
  await waitFor(() => expect(request).toHaveBeenCalledWith(target, expect.objectContaining({ method: "POST" })));
  expect(request.mock.calls.every(([url]) => url.startsWith("/api/admin/seller-support/"))).toBe(true);
});

describe("水滴客服", () => {
  it("marks visible messages read and uploads the reply as multipart", async () => {
    const { user, request, input } = await setup([
      { ...message, senderType: "user", isOwn: false, isRead: false },
    ]);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(path + "/read", {
        method: "PUT",
        body: JSON.stringify({ readerType: "admin" }),
      }),
    );
    await user.click(screen.getByRole("button", { name: "回覆" }));
    await user.type(input, "您好");
    await user.upload(
      screen.getByLabelText("選擇附件"),
      new File(["hi"], "文件.txt", { type: "text/plain" }),
    );
    await user.click(screen.getByRole("button", { name: "傳送" }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        path + "/attachments",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const form = request.mock.calls.find(
      ([url]) => url === path + "/attachments",
    )![1]!.body as FormData;
    expect(JSON.parse(String(form.get("payload")))).toMatchObject({
      content: "您好",
      replyToMessageId: "m",
      clientMessageId: expect.any(String),
    });
    expect((form.get("files") as File).name).toBe("文件.txt");
  });
  it("keeps the focused composer after keyboard and button submission", async () => {
    const { user, input } = await setup();
    await user.type(input, "您好{Enter}");
    await waitFor(() => expect(input).toHaveValue(""));
    expect(input).toHaveFocus();
    await user.type(input, "謝謝");
    await user.click(screen.getByRole("button", { name: "傳送" }));
    await waitFor(() => expect(input).toHaveValue(""));
    expect(input).toHaveFocus();
  });

  it("retains a failed draft and reuses the send ID on retry", async () => {
    const { user, request, input } = await setup(undefined, true);
    await user.type(input, "您好{Enter}");
    await user.click(await screen.findByRole("button", { name: "重試" }));
    const bodies = request.mock.calls
      .filter(([u]) => u === path)
      .map(([, opts]) => opts?.body);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toEqual(bodies[1]);
    await waitFor(() => expect(input).toHaveValue(""));
  });
  it("edits with a version and confirms deletion", async () => {
    const { user, request, input } = await setup();
    await user.click(screen.getByRole("button", { name: "編輯" }));
    await user.clear(input);
    await user.type(input, "已更新");
    await user.click(screen.getByRole("button", { name: "儲存修改" }));
    expect(request).toHaveBeenCalledWith(path + "/m", {
      method: "PATCH",
      body: JSON.stringify({ expectedVersion: 3, content: "已更新" }),
    });
    await user.click(screen.getByRole("button", { name: "刪除" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "確認刪除",
      }),
    );
    expect(request).toHaveBeenCalledWith(path + "/m", {
      method: "DELETE",
      body: JSON.stringify({ expectedVersion: 3 }),
    });
  });
  it("hides other admins' controls and redacts deleted records", async () => {
    await setup([
      { ...message, isOwn: false },
      { ...message, id: "deleted", isDeleted: true, content: "secret" },
    ]);
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.getByText("此訊息已刪除")).toBeVisible();
    expect(screen.queryByRole("button", { name: "編輯" })).toBeNull();
    expect(screen.queryByRole("button", { name: "刪除" })).toBeNull();
  });
  it("enforces the original mutation deadline and batch limits", () => {
    const m = { ...message, mutationWindowMinutes: 1 };
    const sent = Date.parse(m.createdAt);
    expect(canChange(m, sent + 59000)).toBe(true);
    expect(canChange(m, sent + 60000)).toBe(false);
    expect(checkFiles(Array(21).fill(new File(["x"], "f.txt")))).toContain(
      "20",
    );
    expect(checkFiles([{ size: 52428801 } as File])).toContain("50");
    expect(checkFiles([new File([], "f.txt")])).toContain("空白");
  });
  it("handles fragmented SSE frames and ignores heartbeats", async () => {
    const body = new ReadableStream({
      start(c) {
        for (const s of [
          "event: stream.ready\nda",
          "ta: {}\n\n",
          ": heartbeat\n\n",
          "data: {}\r\n\r\n",
        ])
          c.enqueue(new TextEncoder().encode(s));
        c.close();
      },
    });
    vi.spyOn(api, "request").mockResolvedValue(
      new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
    );
    const refresh = vi.fn();
    await listen(new AbortController().signal, refresh);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

it("opens quoted history and returns to the latest messages", async () => {
  const { user, request } = await setup([
    {
      ...message,
      replyTo: {
        id: "old",
        available: true,
        isDeleted: false,
        attachmentCount: 0,
        contentPreview: "舊訊息",
      },
    },
  ]);
  await user.click(screen.getByRole("button", { name: "舊訊息" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      root + "/sync/history/room/around/old?limit=15",
      expect.anything(),
    ),
  );
  await user.click(screen.getByRole("button", { name: "回到最新" }));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "回到最新" })).toBeNull(),
  );
});
it("navigates the image gallery and excludes unsafe links", async () => {
  const { user } = await setup([
    {
      ...message,
      attachments: [
        {
          name: "a.jpg",
          mimeType: "image/jpeg",
          url: "https://example.test/a.jpg",
        },
        {
          name: "b.jpg",
          mimeType: "image/jpeg",
          url: "https://example.test/b.jpg",
        },
        { name: "bad", mimeType: "image/jpeg", url: "javascript:alert(1)" },
      ],
    },
  ]);
  expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
  await user.click(screen.getByAltText("a.jpg"));
  const dialog = within(await screen.findByRole("dialog"));
  await user.click(dialog.getByRole("button", { name: "下一張" }));
  expect(dialog.getByAltText("b.jpg")).toBeVisible();
  expect(dialog.getByText("2 / 2")).toBeVisible();
});

it("labels chat actions on hover and keyboard focus", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  try {
    const { user } = await setup();
    const reply = screen.getByRole("button", { name: "回覆" });
    await user.hover(reply);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("回覆");
    await user.unhover(reply);
    await user.click(screen.getByRole("button", { name: "回覆" }));
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "編輯" })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("編輯");
  } finally {
    vi.unstubAllGlobals();
  }
});
