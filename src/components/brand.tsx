export function Brand({ className = "" }: { className?: string }) {
  // Place the two parts of the supplied vertical logo side by side.
  return (
    <div
      role="img"
      aria-label="水鏡 NEXFLO"
      className={`flex w-fit items-center gap-2 mix-blend-multiply ${className}`}
    >
      <svg aria-hidden="true" width="48" height="62" viewBox="750 430 548 708">
        <image href="/brand/nexflo.png" width="2048" height="2048" />
      </svg>
      <svg aria-hidden="true" width="76" height="52" viewBox="740 1210 568 390">
        <image href="/brand/nexflo.png" width="2048" height="2048" />
      </svg>
    </div>
  );
}
