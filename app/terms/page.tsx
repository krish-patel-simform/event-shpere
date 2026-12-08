import type { Metadata } from "next";
import { TermsOfService } from "@/src/features/legal";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "The rules for using EventSphere.",
};

// Public on purpose: no login, so Google's reviewer and logged-out visitors can read it.
export default function TermsPage() {
  return <TermsOfService />;
}
