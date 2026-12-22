import { cn } from "./cn";

/**
 * A row of buttons where exactly one is pressed: "Chart | Table", "Bar | Pie | Donut",
 * "My items | Full programme".
 */
export function SegmentedControl<Key extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** What the switch changes, for screen readers. */
  label: string;
  options: readonly { key: Key; label: string }[];
  value: Key;
  onChange: (key: Key) => void;
  /** E.g. "w-full": the buttons share the width equally. */
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex rounded-md border border-field", className)}
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={value === option.key}
          onClick={() => onChange(option.key)}
          className={cn(
            "grow px-3 py-1.5 text-sm font-semibold first:rounded-l-md last:rounded-r-md",
            value === option.key
              ? "bg-brand-soft text-brand-soft-foreground"
              : "bg-surface text-foreground hover:bg-surface-subtle",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
