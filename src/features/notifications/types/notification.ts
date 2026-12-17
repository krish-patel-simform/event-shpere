import type { LucideIcon } from "lucide-react";

/** The day sections of the list, newest first. */
export type NotificationGroupKey =
  "today" | "yesterday" | "this-week" | "earlier";

/** Colour family of the round icon; each maps to a soft background and its text colour. */
export type NotificationTone =
  "success" | "warning" | "danger" | "brand" | "neutral";

/** One row of the delivery preferences. `push: null` = that channel does not exist for the row. */
export type NotificationPreference = {
  id: string;
  label: string;
  description?: string;
  email: boolean;
  push: boolean | null;
};

export type NotificationTypeMeta = {
  tone: NotificationTone;
  icon: LucideIcon;
};
