import { api } from "./api";

export type Attachment = {
  url: string;
  mimeType?: string | null;
  name?: string | null;
  size?: number | null;
};
export type Message = {
  id: string;
  version: number;
  createdAt: string;
  senderType: "user" | "admin" | "seller";
  content: string | null;
  attachments?: Attachment[];
  isOwn: boolean;
  isDeleted: boolean;
  isEdited: boolean;
  isRead: boolean;
  mutationWindowMinutes: number | null;
  mutationExpiresAt?: string | null;
  replyTo?: {
    id: string;
    available: boolean;
    isDeleted: boolean;
    contentPreview: string;
    attachmentCount: number;
  } | null;
};
export type Conversation = {
  id: string;
  user: { name: string | null; email: string | null; id: string };
  totalUnread: number;
};
export type Room = Conversation & {
  lastMessage: Message;
  lastActivityAt: string;
};
export type HistoryPage = {
  messages: Message[];
  olderCursor: string | null;
  newerCursor: string | null;
};
export type RoomPage = {
  rooms: Room[];
  total: number;
  page: number;
  totalPages: number;
};
export const root = "/api/admin/chatroom";
export const key = ["support"];
export const sellerRoot = "/api/admin/seller-support";
export const sellerKey = ["seller-support"];
export const historyPath = (id: string, base = root + "/sync") => base + "/history/" + id;
export const preview = (m: Message) =>
  m.isDeleted
    ? "此訊息已刪除"
    : m.content?.trim() || m.attachments?.[0]?.name || "附件";
export const customer = (r: Conversation) => r.user.name || r.user.email || r.user.id;
export function canChange(m: Message, now = Date.now()) {
  if (!m.isOwn || m.isDeleted || m.senderType !== "admin") return false;
  if (m.mutationWindowMinutes === null) return true;
  const sent = Date.parse(m.createdAt);
  return (
    sent <= now &&
    now < sent + m.mutationWindowMinutes * 60000 &&
    (!m.mutationExpiresAt || now < Date.parse(m.mutationExpiresAt))
  );
}
export function checkFiles(files: File[]) {
  if (files.length > 20) return "每則訊息最多 20 個附件。";
  if (files.some((f) => !f.size)) return "檔案不可為空白。";
  if (files.reduce((sum, f) => sum + f.size, 0) > 50 * 1024 * 1024)
    return "附件總大小上限為 50 MB。";
  if (
    files.some(
      (f) =>
        !/^(image|video)\//.test(f.type) &&
        !/\.(pdf|txt|xlsx?|docx?)$/i.test(f.name),
    )
  )
    return "請選擇圖片、影片、PDF、TXT、Word 或 Excel 文件。";
}
export type Draft = {
  content: string;
  files: File[];
  clientMessageId: string;
  replyToMessageId?: string;
};
export function send(id: string, { files, ...payload }: Draft, base = root + "/sync") {
  const path = base + "/message/" + id;
  if (!files.length)
    return api.request<Message>(path, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  const body = new FormData();
  body.append("payload", JSON.stringify(payload));
  files.forEach((f) => body.append("files", f));
  return api.request<Message>(path + "/attachments", { method: "POST", body });
}
export function mutate(id: string, m: Message, content?: string, base = root + "/sync") {
  return api.request(base + "/message/" + id + "/" + m.id, {
    method: content === undefined ? "DELETE" : "PATCH",
    body: JSON.stringify({ expectedVersion: m.version, content }),
  });
}

// Treat events as invalidations. The scoped REST endpoints supply the authoritative
// messages and ownership, including after reconnects and missed events.
export async function listen(signal: AbortSignal, refresh: () => void, endpoint = root) {
  const response = await api.request<Response>(endpoint + "/events", {
    headers: { Accept: "text/event-stream" },
    signal,
  });
  if (
    !response.body ||
    !response.headers.get("content-type")?.includes("text/event-stream")
  )
    throw Error("No chat stream");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop()!;
      if (frames.some((frame) => /^data:/m.test(frame))) refresh();
    }
  } finally {
    await reader.cancel();
  }
}
