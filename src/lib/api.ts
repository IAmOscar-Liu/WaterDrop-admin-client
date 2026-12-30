import type {
  Account,
  ConsentPolicy,
  ConsentVersion,
  VersionPage,
  VersionFilter,
} from "./types";

const messages: Record<string, string> = {
  CHAT_MESSAGE_WINDOW_EXPIRED: "已超過可編輯或刪除的時間。",
  CHAT_MESSAGE_NOT_OWNER: "只能修改自己傳送的訊息。",
  CHAT_MESSAGE_VERSION_CONFLICT: "訊息已更新，請重新選取。",
  CHAT_MESSAGE_DELETED: "此訊息已刪除。",
  ADMIN_ROLE_REQUIRED: "此後台僅限平台管理員登入。",
  CONSENT_POLICY_CHANGED: "政策已由其他管理員更新，請重新載入後再確認操作。",
  TRANSFER_RECIPIENT_CHANGED: "買家已更新收款資料。若確認尚未匯款，請填寫審核說明並點選「退回補件」，由賣家重新提交。若已匯款或結果不明，請先查核，勿重複付款。",
  CONSENT_VERSION_EXISTS: "此版本編號已存在，請使用新的版本編號。",
  CONSENT_VERSION_PUBLISHED: "已發布的版本不能再次啟用，請建立新版本。",
  CONSENT_UNAVAILABLE: "同意書暫時無法使用，請稍後重試。",
  VALIDATION_FAILED: "資料格式不正確，請檢查必填欄位與檔案內容。",
  UNAUTHENTICATED: "登入已失效，請重新登入。",
  FORBIDDEN: "您沒有執行此操作的權限。",
};
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public requestId?: string,
  ) {
    super(
      messages[code] ||
        (
          {
            0: "無法連線至伺服器，請檢查網路後重試。",
            400: "請檢查輸入內容。",
            401: "登入已失效，請重新登入。",
            403: "您沒有執行此操作的權限。",
            404: "找不到此資料，請重新載入後再試。",
            409: "資料已變更，請重新載入後再確認操作。",
            413: "檔案不可超過 2 MiB。",
            429: "操作過於頻繁，請稍後重試。",
          } as Record<number, string>
        )[status] ||
        "伺服器暫時無法完成操作，請稍後重試。",
    );
  }
}
export const errorMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : "暫時無法完成操作，請稍後重試。";

export class ApiClient {
  private token: string | null = null;
  private accountId: string | null = null;
  private refreshTask: Promise<Account> | null = null;
  epoch = 0;
  onExpired?: () => void;
  onRefreshed?: (account: Account) => void;
  constructor(private fetcher: typeof fetch = (...args) => fetch(...args)) {}
  beginSession() {
    this.epoch++;
    this.token = null;
    this.accountId = null;
    this.refreshTask = null;
    return this.epoch;
  }
  establish(token: string, user: Account) {
    if (!token || user.role !== "admin" || user.status !== "active")
      throw new ApiError(403, "ADMIN_ROLE_REQUIRED");
    this.token = token;
    this.accountId = user.id;
  }
  private async failure(response: Response): Promise<ApiError> {
    const body = await response.json().catch(() => ({}));
    return new ApiError(
      response.status,
      typeof body.code === "string" ? body.code : `HTTP_${response.status}`,
      typeof body.requestId === "string" ? body.requestId : undefined,
    );
  }
  async request<T>(
    path: string,
    options: RequestInit = {},
    auth = true,
    text = false,
    retry = true,
  ): Promise<T> {
    const epoch = this.epoch;
    const headers = new Headers(options.headers);
    const stream = headers.get("Accept") === "text/event-stream";
    if (!stream) headers.set("Accept", text ? "text/html" : "application/json");
    if (
      options.body &&
      !(options.body instanceof FormData) &&
      !headers.has("Content-Type")
    )
      headers.set("Content-Type", "application/json");
    if (auth && this.token)
      headers.set("Authorization", `Bearer ${this.token}`);
    let response: Response;
    try {
      response = await this.fetcher(path, {
        ...options,
        headers,
        credentials: "same-origin",
        cache: "no-store",
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        throw error;
      throw new ApiError(0, "NETWORK_ERROR");
    }
    if (epoch !== this.epoch) throw new ApiError(401, "UNAUTHENTICATED");
    if (response.status === 401 && auth && retry && this.token) {
      await this.refresh();
      if (epoch !== this.epoch) throw new ApiError(401, "UNAUTHENTICATED");
      return this.request<T>(path, options, auth, text, false);
    }
    if (!response.ok) {
      if (response.status === 401 && auth) this.onExpired?.();
      throw await this.failure(response);
    }
    if (stream) return response as T;
    if (text) return (await response.text()) as T;
    const body = await response.json();
    if (body.success !== true)
      throw new ApiError(
        response.status,
        body.code || "REQUEST_FAILED",
        body.requestId,
      );
    return body.data as T;
  }
  refresh(): Promise<Account> {
    if (this.refreshTask) return this.refreshTask;
    const epoch = this.epoch;
    const task = (async () => {
      try {
        const response = await this.fetcher(
          "/api/admin/account/refresh-token",
          { method: "POST", credentials: "same-origin", cache: "no-store" },
        );
        if (!response.ok) throw await this.failure(response);
        const body = await response.json();
        if (body.success !== true || typeof body.data?.token !== "string")
          throw new ApiError(401, "UNAUTHENTICATED");
        const me = await this.fetcher("/api/admin/account/me", {
          headers: { Authorization: `Bearer ${body.data.token}` },
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!me.ok) throw await this.failure(me);
        const profile = await me.json();
        if (epoch !== this.epoch) throw new ApiError(401, "UNAUTHENTICATED");
        if (
          profile.success !== true ||
          !profile.data ||
          profile.data.role !== "admin" ||
          profile.data.status !== "active"
        )
          throw new ApiError(403, "ADMIN_ROLE_REQUIRED");
        if (this.accountId && this.accountId !== profile.data.id)
          throw new ApiError(401, "UNAUTHENTICATED");
        this.establish(body.data.token, profile.data);
        this.onRefreshed?.(profile.data);
        return profile.data as Account;
      } catch (error) {
        if (epoch === this.epoch) {
          this.token = null;
          this.accountId = null;
          this.onExpired?.();
        }
        if (error instanceof ApiError) throw error;
        throw new ApiError(0, "NETWORK_ERROR");
      }
    })();
    this.refreshTask = task;
    void task
      .finally(() => {
        if (this.refreshTask === task) this.refreshTask = null;
      })
      .catch(() => {});
    return task;
  }
  async login(email: string, password: string): Promise<Account> {
    const epoch = this.beginSession();
    const data = await this.request<{ token: string; user: Account }>(
      "/api/admin/account/admin-login",
      { method: "POST", body: JSON.stringify({ email, password }) },
      false,
    );
    if (epoch !== this.epoch) throw new ApiError(401, "UNAUTHENTICATED");
    this.establish(data.token, data.user);
    return data.user;
  }
  async logout() {
    await this.request(
      "/api/admin/account/logout",
      { method: "POST" },
      true,
      false,
      false,
    );
    this.beginSession();
  }
}
export const api = new ApiClient();
export const consentApi = {
  policy: (signal?: AbortSignal) =>
    api.request<ConsentPolicy>("/api/admin/user-consent", { signal }),
  versions: (page: number, status: VersionFilter, signal?: AbortSignal, limit = 10) =>
    api.request<VersionPage>(
      `/api/admin/user-consent/versions?page=${page}&limit=${limit}${status === "all" ? "" : `&status=${status}`}`,
      { signal },
    ),
  preview: (id: string, signal?: AbortSignal) =>
    api.request<string>(
      `/api/admin/user-consent/versions/${encodeURIComponent(id)}/preview`,
      { signal },
      true,
      true,
    ),
  upload: (file: File, version: string, title: string) => {
    const body = new FormData();
    body.set("file", file);
    body.set("version", version);
    body.set("title", title);
    return api.request<ConsentVersion>("/api/admin/user-consent/versions", {
      method: "POST",
      body,
    });
  },
  publish: (id: string, revision: number) =>
    api.request<ConsentPolicy>(
      `/api/admin/user-consent/versions/${encodeURIComponent(id)}/publish`,
      {
        method: "POST",
        body: JSON.stringify({ expectedPolicyRevision: revision }),
      },
    ),
  enforcement: (enabled: boolean, revision: number) =>
    api.request<ConsentPolicy>("/api/admin/user-consent/enforcement", {
      method: "PUT",
      body: JSON.stringify({ enabled, expectedPolicyRevision: revision }),
    }),
};
