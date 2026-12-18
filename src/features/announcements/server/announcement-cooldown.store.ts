import "server-only";
import { getRedis } from "../../../core/redis/redis";
import { ANNOUNCEMENT_COOLDOWN_SECONDS } from "../constants";

// One key per event, so every event has its own cooldown.
const cooldownKey = (eventId: string) => `announcement:cooldown:${eventId}`;

/** Redis access for the "one announcement at a time" cooldown. Holds no content: a flag with an expiry. */
export const announcementCooldownStore = {
  /**
   * Asks to send an announcement for this event now. True = go ahead, and the cooldown starts;
   * false = one was sent less than ANNOUNCEMENT_COOLDOWN_SECONDS ago. SET ... NX only writes when
   * the key does not exist, in one step, so two requests at the same moment cannot both get true.
   * Redis deletes the key at the end of the cooldown. If Redis is down the command throws and the
   * request fails (fail closed): a send is never allowed through unchecked.
   */
  async claim(eventId: string): Promise<boolean> {
    const set = await getRedis().set(
      cooldownKey(eventId),
      "1",
      "EX",
      ANNOUNCEMENT_COOLDOWN_SECONDS,
      "NX",
    );
    return set === "OK";
  },
};

export type AnnouncementCooldownStore = typeof announcementCooldownStore;
