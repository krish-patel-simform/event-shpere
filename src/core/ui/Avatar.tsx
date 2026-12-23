"use client";

import { useState } from "react";
import { cn } from "./cn";

/** "Ananya Rao" -> "AR"; one name -> one letter. Used when a user has no profile photo. */
export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/**
 * A round badge: the person's photo when there is one (`src`), otherwise their initials. Also the
 * initials when the photo cannot be loaded (deleted, blocked, offline), so a broken-image icon is
 * never shown. Decorative: the name is always shown next to it.
 */
export function Avatar({
  name,
  src,
  className,
}: {
  name: string;
  /** The photo's URL. Null or missing = initials. */
  src?: string | null;
  className?: string;
}) {
  // The URL that failed to load, so a NEW photo (another URL) is tried again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (src && src !== failedSrc) {
    return (
      // A plain <img>: the photo comes from Cloudinary's CDN, which next/image would have to be
      // configured for, and the server already sends it at the size it is shown.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => setFailedSrc(src)}
        className={cn("size-9 shrink-0 rounded-full object-cover", className)}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-soft-foreground",
        className,
      )}
    >
      {getInitials(name)}
    </span>
  );
}
