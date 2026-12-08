import type { Metadata } from "next";
import { PrivacyPolicy } from "@/src/features/legal";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What EventSphere collects, how it is used, and how to control it, including Google Calendar data.",
};

// Public on purpose: no login, so Google's reviewer and logged-out visitors can read it.
export default function PrivacyPage() {
  return <PrivacyPolicy />;
}
