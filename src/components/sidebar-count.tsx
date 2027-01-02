export function SidebarCount({ count, label }: { count?: number | string; label?: string }) {
  if (!count) return null;
  return (
    <span aria-label={label} className="ml-auto shrink-0 rounded-full bg-red-600 px-2 text-xs text-white">
      {count}
    </span>
  );
}
