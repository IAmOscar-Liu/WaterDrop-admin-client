export type Dispatch =
  | { method: "carrier"; carrier: string; trackingNumber: string }
  | { method: "self"; note?: string };

export function HomeDispatch({ saved }: { saved?: Dispatch }) {
  if (!saved) return null;
  return (
    <div className="mt-2 flex items-baseline gap-3">
      <span className="shrink-0 text-slate-500">出貨資訊</span>
      <span className="min-w-0 break-all font-medium">
        {saved.method === "carrier"
          ? saved.carrier + " · 物流單號 " + saved.trackingNumber
          : saved.note ? "賣家親送 · " + saved.note : "賣家親送"}
      </span>
    </div>
  );
}
