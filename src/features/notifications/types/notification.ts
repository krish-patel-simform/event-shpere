import type { LucideIcon } from "lucide-react";

/** The day sections of the list, newest first. */
export type NotificationGroupKey =
  "today" | "yesterday" | "this-week" | "earlier";

/** Colour family of the round icon; each maps to a soft background and its text colour. */
export type NotificationTone =
  "success" | "warning" | "danger" | "brand" | "neutral";

export type NotificationTypeMeta = {
  tone: NotificationTone;
  icon: LucideIcon;
};
