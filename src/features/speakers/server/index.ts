// Server-only entry of the speakers feature: what route handlers import.
import "server-only";

export { speakerService, type SpeakerService } from "./speaker.service";
export { speakerSessionService } from "./speaker-session.service";
