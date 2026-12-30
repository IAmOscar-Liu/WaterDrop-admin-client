import { Button } from "@/components/ui/button";

export type Counts = Record<string, number>;

export function StatusCount({ value }: { value?: number }) {
  if (value == null) return null;
  return (
    <span className="ml-1 inline-flex min-w-5 justify-center rounded-full bg-slate-500/15 px-1.5 text-xs leading-5 tabular-nums group-aria-pressed:bg-white/20">
      {value.toLocaleString("zh-TW")}
    </span>
  );
}

export function StatusTabs({
  label,
  tabs,
  counts,
  active,
  onChange,
}: {
  label: string;
  tabs: Record<string, string>;
  counts?: Counts;
  active: string;
  onChange: (status: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {Object.entries(tabs).map(([key, title]) => (
        <Button
          key={key}
          type="button"
          className="group gap-1"
          size="sm"
          aria-pressed={active === key}
          variant={active === key ? "default" : "outline"}
          onClick={() => onChange(key)}
        >
          {title}{" "}
          <StatusCount value={counts?.[key]} />
        </Button>
      ))}
    </div>
  );
}
