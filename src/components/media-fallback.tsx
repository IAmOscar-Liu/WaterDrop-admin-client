import { useState, type SyntheticEvent } from "react";

export const missingImage = "/fallback/photo_not_found.jpg";

export function replaceBrokenImage({ currentTarget }: SyntheticEvent<HTMLImageElement>) {
  if (currentTarget.getAttribute("src") !== missingImage) currentTarget.src = missingImage;
}

export function MediaVideo({ src }: { src: string }) {
  const [failed, setFailed] = useState("");
  const fallback = failed === src;
  return (
    <div>
      {fallback && <p role="status" className="p-2 text-xs">原影片無法載入，以下為替代影片</p>}
      <video
        className="max-h-64 max-w-full rounded-lg"
        controls
        playsInline
        preload="metadata"
        src={fallback ? "/fallback/video.mp4" : src}
        onError={fallback ? undefined : () => setFailed(src)}
      />
    </div>
  );
}
