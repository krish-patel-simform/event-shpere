"use client";

import { useSearchParams } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { Tabs, tabId, type Tab } from "@/src/core/ui";

type Key = "main" | "polls";

/**
 * The tabs of a session page: the page's own content ("Overview" for the speaker, "Attendees" for
 * the organizer) and the session's "Polls". Both panels stay mounted and the other one is hidden,
 * so what someone typed or created in Polls survives a switch of tab. `?tab=polls` in the address
 * opens the Polls tab first: that is where a row of the polls overview leads.
 */
export function SessionTabs({
  mainLabel,
  main,
  polls,
}: {
  mainLabel: string;
  main: ReactNode;
  polls: ReactNode;
}) {
  const requested = useSearchParams()?.get("tab");
  const [value, setValue] = useState<Key>(
    requested === "polls" ? "polls" : "main",
  );
  const panelId = useId();
  const tabs: readonly Tab<Key>[] = [
    { key: "main", label: mainLabel },
    { key: "polls", label: "Polls" },
  ];

  return (
    <div className="space-y-5">
      <Tabs
        label="Session sections"
        tabs={tabs}
        value={value}
        onChange={setValue}
        panelId={panelId}
      />
      <div id={panelId} role="tabpanel" aria-labelledby={tabId(panelId, value)}>
        <div hidden={value !== "main"}>{main}</div>
        <div hidden={value !== "polls"}>{polls}</div>
      </div>
    </div>
  );
}
