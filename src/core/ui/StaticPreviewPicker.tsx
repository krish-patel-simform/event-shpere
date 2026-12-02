import { SourceBadge } from "./SourceBadge";

/**
 * A "Preview" picker marked Static, for a screen that runs on sample data: it lets a reviewer see
 * each state of the page (loading, error, a failed payout...) before the API exists. It is removed
 * when the screen is wired to the API.
 */
export function StaticPreviewPicker<Key extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: Key;
  /** Each choice's value and what the reviewer reads. */
  options: Readonly<Record<Key, string>>;
  onChange: (value: Key) => void;
  className?: string;
}) {
  return (
    <label
      className={`flex flex-wrap items-center gap-2 text-sm text-muted ${className ?? ""}`}
    >
      <SourceBadge source="static" />
      Preview
      <select
        aria-label="Preview state"
        value={value}
        onChange={(event) => onChange(event.target.value as Key)}
        className="rounded-md border border-field bg-surface px-2 py-1.5 text-foreground"
      >
        {(Object.entries(options) as [Key, string][]).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
