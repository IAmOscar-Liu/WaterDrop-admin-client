import { api } from "./api";

export const endpoint = "/api/admin/seller-earnings/requests";
export const statuses = {
  pending: "待我處理",
  processing: "付款處理中",
  completed: "已完成",
  rejected: "已拒絕",
  cancelled: "已取消",
};
export type Status = keyof typeof statuses;
export type Direction = "deposit" | "withdrawal";
export type WalletRow = {
  id: string;
  sellerId: string;
  sellerName: string;
  wallet: "advertising" | "revenue";
  direction: Direction;
  status: Status;
  createdAt: string;
  updatedAt: string;
  cash: string;
  coins: string;
  requestedCash: string;
  requestedCoins: string;
  reason?: string;
  history: {
    status: Status;
    at: string;
    actorId?: string;
    mockBankReceipt?: { reference: string; amount: number; paidAt: string };
    actorName?: string;
    reason?: string;
    cash?: string;
    coins?: string;
  }[];
};
export type Detail = {
  request: WalletRow;
  mockPayout?: boolean;
  bankChanged: boolean;
  bank: null | {
    bankName?: string;
    bankCode: string;
    bankAccount: string;
    bankAccountName: string;
    version: string;
  };
};
type Page = {
  requests: WalletRow[];
  total: number;
  totalPages: number;
  counts: Record<Status, number>;
};
export function queue(direction: Direction, filters: Record<string, string>) {
  const params = new URLSearchParams({ direction, ...filters }).toString();
  return {
    queryKey: [endpoint, "list", params],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      api.request<Page>(endpoint + "?" + params, { signal }),
    refetchInterval: (query: { state: { data?: Page } }) =>
      query.state.data?.counts?.processing ? 1000 : 15000,
    refetchOnWindowFocus: "always" as const,
  };
}
export const walletName = (r: WalletRow) =>
  r.wallet === "advertising" ? "廣告錢包" : "收益錢包";
export const format = (n: string | number) =>
  Number(n).toLocaleString("zh-TW", { maximumFractionDigits: 6 });
export const amounts = (cash: string, coins: string, display = format) =>
  "NT$ " +
  display(cash) +
  (Number(coins) > 0 ? " ＋ " + display(coins) + " 金幣" : "");
export function validAmounts(r: WalletRow, cash: string, coins: string) {
  const pattern =
    r.direction === "deposit"
      ? /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/
      : /^(0|[1-9]\d{0,11})$/;
  return (
    pattern.test(cash) &&
    /^(0|[1-9]\d{0,11})$/.test(coins) &&
    Number(cash) <= Number(r.cash) &&
    Number(coins) <= Number(r.coins) &&
    Number(coins) % 10 === 0 &&
    Number(cash) + Number(coins) > 0
  );
}
