// Server-only entry of the polls feature: what route handlers import.
import "server-only";

export { pollChangeSignal } from "./poll-change-signal";
export { pollService, type PollService } from "./poll.service";
