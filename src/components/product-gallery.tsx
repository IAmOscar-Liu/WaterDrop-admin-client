import { useState } from "react";
import { Dialog as Modal } from "radix-ui";
import { X } from "lucide-react";
import Lightbox from "yet-another-react-lightbox";
import { Inline, Zoom, Counter } from "yet-another-react-lightbox/plugins";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/counter.css";

export function ProductGallery({
  images,
  fail,
}: {
  images: string[];
  fail: (url: string) => void;
}) {
  const [selected, setSelected] = useState<{
    url: string;
    trigger: HTMLButtonElement;
  }>();
  return (
    <Modal.Root
      open={!!selected}
      onOpenChange={(open) => {
        if (!open) setSelected(undefined);
      }}
    >
      <div className="flex gap-2 overflow-x-auto">
        {images.map((url, i) => (
          <button
            key={url}
            type="button"
            onClick={(e) => setSelected({ url, trigger: e.currentTarget })}
            className="shrink-0 cursor-zoom-in rounded-lg focus-visible:outline-offset-[-2px]"
          >
            <img
              className="size-24 rounded-lg border object-contain"
              alt={`商品圖片 ${i + 1}`}
              src={url}
              onError={() => fail(url)}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </button>
        ))}
      </div>
      {selected && (
        <Modal.Portal>
          <Modal.Overlay className="fixed inset-0 z-[60] bg-black" />
          <Modal.Content
            className="fixed inset-0 z-[60] bg-black text-white outline-none"
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              selected.trigger.focus();
            }}
          >
            <Modal.Title className="sr-only">商品圖片預覽</Modal.Title>
            <Lightbox
              plugins={[Inline, Zoom, Counter]}
              index={Math.max(0, images.indexOf(selected.url))}
              slides={images.map((src, i) => ({
                src,
                alt: `商品圖片 ${i + 1}`,
              }))}
              carousel={{
                finite: true,
                imageProps: { referrerPolicy: "no-referrer" },
              }}
              controller={{ focus: true, touchAction: "none" }}
              zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }}
              labels={{
                Previous: "上一張",
                Next: "下一張",
                "Zoom in": "放大",
                "Zoom out": "縮小",
              }}
              toolbar={{
                buttons: [
                  <Modal.Close
                    key="close"
                    aria-label="關閉圖片預覽"
                    className="yarl__button"
                  >
                    <X />
                  </Modal.Close>,
                ],
              }}
            />
          </Modal.Content>
        </Modal.Portal>
      )}
    </Modal.Root>
  );
}
