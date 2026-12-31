import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Feedback } from "@/components/feedback";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export type Dispatch =
  | { method: "carrier"; carrier: string; trackingNumber: string }
  | { method: "self"; note?: string };

type Shipment = {
  id: string;
  merchantTradeNo: string;
  status: string;
  metadata?: { dispatch?: Dispatch; temperature?: string } | null;
};

export function HomeDispatch({ delivery, paid }: { delivery: Shipment; paid: boolean }) {
  const client = useQueryClient();
  const saved = delivery.metadata?.dispatch;
  const [action, setAction] = useState<"shipped" | "delivered">();
  const [method, setMethod] = useState<Dispatch["method"]>("carrier");
  const [carrier, setCarrier] = useState("");
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  const shipped = delivery.status === "shipped";
  const confirming = action === "delivered";
  const self = method === "self";
  const title = confirming ? "確認已送達" : shipped ? "補登出貨資料" : "確認出貨";
  const update = useMutation({
    mutationFn: () => {
      const dispatch = self
        ? { method, ...(confirming && { note: note.trim() }) }
        : { method, carrier: carrier.trim(), trackingNumber: tracking.trim() };
      return api.request("/api/admin/delivery/" + delivery.id, {
        method: "PUT",
        body: JSON.stringify({
          status: action,
          ...((!confirming || self) && { metadata: { dispatch } }),
        }),
      });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["orders"] });
      setAction(undefined);
    },
  });
  return (
    <div className="mt-2 space-y-2 break-all text-sm">
      {saved?.method === "carrier" && <p>{saved.carrier} · 物流單號 {saved.trackingNumber}</p>}
      {saved?.method === "self" && <p>賣家親送{saved.note && " · " + saved.note}</p>}
      {paid && (delivery.status === "pending" || shipped) && (
        <Button variant="outline" onClick={() => {
          update.reset();
          setAction(shipped && saved ? "delivered" : "shipped");
          setMethod(saved?.method ?? "carrier");
          setNote(saved?.method === "self" ? saved.note ?? "" : "");
          setCarrier("");
          setTracking("");
        }}>
          {shipped ? saved ? "確認已送達" : "補登出貨資料" : "登記出貨"}
        </Button>
      )}
      <Dialog open={!!action} onOpenChange={(open) => { if (!open && !update.isPending) setAction(undefined); }}>
        <DialogContent showCloseButton={!update.isPending}>
          <DialogTitle className="font-semibold">{title}</DialogTitle>
          <DialogDescription className="break-all">
            {delivery.merchantTradeNo || delivery.id} · {confirming
              ? "請先核對實際送達情形。確認後將開始計算各品項退貨期限，無法撤回。"
              : "請核對實際出貨資料。買家可查看配送方式及物流單號。"}
          </DialogDescription>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            if (!update.isPending) update.mutate();
          }}>
            {!confirming && (
              <Select value={method} onValueChange={value => setMethod(value as Dispatch["method"])}>
                <SelectTrigger className="w-full" aria-label="配送方式"><SelectValue /></SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="carrier">物流商配送</SelectItem>
                  <SelectItem value="self">賣家親送</SelectItem>
                </SelectContent>
              </Select>
            )}
            {!confirming && !self && (
              <>
                <label className="block">物流商<Input required maxLength={80} value={carrier} onChange={(e) => setCarrier(e.target.value)} /></label>
                <label className="block">物流單號<Input required maxLength={100} value={tracking} onChange={(e) => setTracking(e.target.value)} /></label>
              </>
            )}
            {confirming && saved?.method === "carrier" && <p>{saved.carrier} · {saved.trackingNumber}</p>}
            {confirming && self && (
              <label className="block">親送備註（買家可見）
                <textarea className="mt-1 w-full rounded-lg border p-2" required maxLength={500}
                  placeholder="例如：已交由管理室代收" value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            )}
            {update.error && <Feedback error message={errorMessage(update.error)} />}
            <Button className="w-full" disabled={update.isPending || (confirming
              ? self && !note.trim() : !self && (!carrier.trim() || !tracking.trim()))}>
              {update.isPending ? "儲存中…" : title}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
