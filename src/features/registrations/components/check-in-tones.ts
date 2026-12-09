import {
  CircleAlert,
  CircleCheck,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { CheckInResultTone } from "../utils/check-in-result";

/**
 * The colours and icon of a check-in answer: green = let them in, amber = notice, red = do not
 * let them in. One table, so the status panel and the camera's banner always agree.
 */
export const TONES: Record<
  CheckInResultTone,
  { box: string; icon: LucideIcon }
> = {
  success: {
    box: "border-success/30 bg-success-soft text-success",
    icon: CircleCheck,
  },
  warning: {
    box: "border-warning/40 bg-warning-soft text-warning",
    icon: TriangleAlert,
  },
  danger: {
    box: "border-danger/40 bg-danger-soft text-danger",
    icon: CircleAlert,
  },
};
