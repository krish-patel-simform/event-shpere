import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
import {
  ConflictError,
  ServiceUnavailableError,
} from "../../../core/http/errors";
import { reportFailure } from "../../../core/http/report-failure";
import type { AgendaItemDto } from "../../agenda";
import { agendaService } from "../../agenda/server";
import {
  googleCallbackQuery,
  type CalendarCallbackResult,
  type CalendarStatusDto,
  type ConnectUrlDto,
  type RemoveEventsResultDto,
  type SyncResultDto,
} from "../schemas/calendar.schemas";
import { toGoogleEvent } from "../utils/google-event";
import {
  calendarRepository,
  type CalendarRepository,
  type SyncedEventRow,
} from "./calendar.repository";
import {
  googleCalendarClient,
  type GoogleCalendarClient,
} from "./google-calendar.client";
import {
  buildGoogleAuthorizationUrl,
  createAuthorizationChecks,
  exchangeAuthorizationCode,
  isInvalidGrant,
  refreshGoogleAccessToken,
  revokeGoogleToken,
} from "./google-oauth.client";
import { oauthStateStore, type OauthStateStore } from "./oauth-state.store";
import { syncLockStore, type SyncLockStore } from "./sync-lock.store";
import { decryptToken, encryptToken } from "./token-crypto";

/** Who is asking: the signed-in user from the access token. */
export type CalendarActor = Pick<CurrentUser, "id">;

/** The scope that lets us create, update and delete events. The person can untick it on Google's screen. */
export const CALENDAR_EVENTS_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";

/** "primary" is the person's main calendar. New events always go there. */
const DEFAULT_CALENDAR_ID = "primary";

/** Everything the service needs from outside, so a test can replace Google, Redis and the database. */
export type CalendarServiceDeps = {
  repository: CalendarRepository;
  stateStore: OauthStateStore;
  syncLock: SyncLockStore;
  agenda: {
    listFirstChoices: (actor: CalendarActor) => Promise<AgendaItemDto[]>;
  };
  calendar: GoogleCalendarClient;
  google: {
    createChecks: typeof createAuthorizationChecks;
    buildUrl: typeof buildGoogleAuthorizationUrl;
    exchangeCode: typeof exchangeAuthorizationCode;
    refreshAccessToken: typeof refreshGoogleAccessToken;
    isInvalidGrant: typeof isInvalidGrant;
    revoke: typeof revokeGoogleToken;
  };
  crypto: {
    encrypt: typeof encryptToken;
    decrypt: typeof decryptToken;
  };
  now?: () => Date;
};

const RECONNECT_REQUIRED = () =>
  new ConflictError(
    "GOOGLE_RECONNECT_REQUIRED",
    "Google no longer accepts the connection: connect your Google Calendar again",
  );

/**
 * Google Calendar connection and sync (BONUS-3). A person connects one Google account once; we
 * keep an encrypted refresh token and use it later to talk to Google for them. Every method works
 * on the signed-in user's own rows: the user id comes from the login, never from the request.
 *
 * - startConnect: remembers a one-time attempt (state, nonce, PKCE secret) in Redis and gives the
 *   Google consent URL.
 * - completeConnect: the one method that takes no signed-in user. The person comes back from
 *   Google in a plain browser navigation, where an expired 15-minute login cannot be renewed, so
 *   the owner is read from the attempt itself: the one-time `state` that startConnect saved for a
 *   signed-in user. It swaps the code for tokens and saves the encrypted refresh token for THAT
 *   user. It ANSWERS with a result word instead of throwing, because the caller is a browser being
 *   redirected, not an API client.
 * - syncAgenda: puts the first choice of every clash group that is not over into the person's
 *   Google Calendar. A session that is already there is updated, a new one is created, and one that
 *   is no longer a first choice (removed, demoted to a backup, cancelled) is deleted from Google.
 * - removeSyncedEvents: deletes every event we created, and forgets them. The agenda is untouched.
 * - removeSessionEvents / removeEventEvents: after sessions left the agenda, delete just their
 *   Google events (saved user + session -> Google event id). Best effort, never throws.
 * - disconnect: tells Google to forget the token, then removes our rows. It works even when Google
 *   cannot be reached or the token is already dead.
 */
export function createCalendarService(deps: CalendarServiceDeps) {
  const { repository, stateStore, syncLock, agenda, calendar, google, crypto } =
    deps;
  const now = deps.now ?? (() => new Date());

  /**
   * A fresh access token for the person, or the reason there is none. A refresh token Google
   * refuses (`invalid_grant`) means the person must connect again, and we remember that.
   */
  async function openConnection(actor: CalendarActor): Promise<string> {
    const connection = await repository.findConnection(actor.id);
    if (!connection) {
      throw new ConflictError(
        "GOOGLE_NOT_CONNECTED",
        "Connect your Google Calendar first",
      );
    }
    if (connection.status === "needs_reconnect") throw RECONNECT_REQUIRED();

    try {
      return await google.refreshAccessToken(
        crypto.decrypt(connection.refreshTokenEncrypted),
      );
    } catch (error) {
      if (google.isInvalidGrant(error)) {
        await repository.markNeedsReconnect(actor.id);
        throw RECONNECT_REQUIRED();
      }
      reportFailure("[calendar] token refresh failed:", error);
      throw new ServiceUnavailableError(
        "GOOGLE_UNAVAILABLE",
        "Google Calendar cannot be reached right now, try again shortly",
      );
    }
  }

  /** One sync or remove per person at a time: a second click is refused, not queued. */
  async function withSyncLock<T>(
    actor: CalendarActor,
    work: () => Promise<T>,
  ): Promise<T> {
    if (!(await syncLock.acquire(actor.id))) {
      throw new ConflictError(
        "SYNC_IN_PROGRESS",
        "Your calendar is already being updated, wait a moment",
      );
    }
    try {
      return await work();
    } finally {
      // A failed release must not hide the real result; the lock expires on its own.
      await syncLock.release(actor.id).catch(() => undefined);
    }
  }

  /**
   * Deletes from Google the events behind `findRows` (the person's own synced rows) and forgets
   * them. BEST EFFORT, and it never throws: the caller already changed the agenda, and Google being
   * slow, down or disconnected must not turn that into an error. Whatever is not deleted here keeps
   * its row, so the next Sync (it deletes every synced session that is no longer wanted) or
   * "Remove events" finishes the job.
   *
   * - Nobody connected, or the session never synced: no row, so no Google call at all.
   * - A sync or remove is running for this person: skipped, the same next Sync cleans up.
   */
  async function removeEventsBehind(
    actor: CalendarActor,
    findRows: () => Promise<SyncedEventRow[]>,
  ): Promise<void> {
    try {
      const rows = await findRows();
      if (rows.length === 0) return;
      if (!(await syncLock.acquire(actor.id))) return;
      try {
        const accessToken = await openConnection(actor);
        for (const row of rows) {
          try {
            await calendar.deleteEvent(
              accessToken,
              row.calendarId,
              row.googleEventId,
            );
            await repository.deleteSyncedEvent(actor.id, row.sessionId);
          } catch (error) {
            reportFailure("[calendar] removing one event failed:", error);
          }
        }
      } finally {
        await syncLock.release(actor.id).catch(() => undefined);
      }
    } catch (error) {
      // A connection Google refused (reconnect needed) or a Google outage is already known and,
      // for the outage, already reported by openConnection: nothing more to say.
      if (
        !(error instanceof ConflictError) &&
        !(error instanceof ServiceUnavailableError)
      ) {
        reportFailure(
          "[calendar] removing events after an agenda change failed:",
          error,
        );
      }
    }
  }

  return {
    async startConnect(actor: CalendarActor): Promise<ConnectUrlDto> {
      const checks = google.createChecks();
      await stateStore.save(checks.state, {
        userId: actor.id,
        nonce: checks.nonce,
        codeVerifier: checks.codeVerifier,
      });
      return { url: await google.buildUrl(checks) };
    },

    async completeConnect(
      params: URLSearchParams,
    ): Promise<CalendarCallbackResult> {
      const query = googleCallbackQuery.safeParse(
        Object.fromEntries(params.entries()),
      );
      if (!query.success || !query.data.state) return "failed";

      // Used once: whatever happens next, this state cannot be replayed. An unknown, expired or
      // already used state is not an attempt we started, so nothing is saved for anybody.
      let attempt;
      try {
        attempt = await stateStore.consume(query.data.state);
      } catch (error) {
        reportFailure("[calendar] reading the connect attempt failed:", error);
        return "failed";
      }
      if (!attempt) return "failed";

      // The person pressed "Cancel" on Google's screen.
      if (query.data.error) return "denied";
      if (!query.data.code) return "failed";

      try {
        const grant = await google.exchangeCode(params, {
          state: query.data.state,
          nonce: attempt.nonce,
          codeVerifier: attempt.codeVerifier,
        });
        // No refresh token or no email: a connection would be useless, so save nothing.
        if (!grant.refreshToken || !grant.email) return "failed";
        // They unticked the calendar box: connected to Google but unable to write events.
        if (!grant.scope.split(" ").includes(CALENDAR_EVENTS_SCOPE)) {
          return "no_calendar_access";
        }
        await repository.saveConnection({
          // The owner of the attempt: only a signed-in user could have started it.
          userId: attempt.userId,
          googleEmail: grant.email,
          refreshTokenEncrypted: crypto.encrypt(grant.refreshToken),
          scope: grant.scope,
        });
        return "connected";
      } catch (error) {
        reportFailure("[calendar] connect failed:", error);
        return "failed";
      }
    },

    async getStatus(actor: CalendarActor): Promise<CalendarStatusDto> {
      const connection = await repository.findConnection(actor.id);
      if (!connection) return { connected: false };
      return {
        connected: true,
        googleEmail: connection.googleEmail,
        status: connection.status,
        autoSync: connection.autoSync,
        connectedAt: connection.connectedAt.toISOString(),
      };
    },

    /**
     * Makes the person's Google Calendar match their agenda. A problem with ONE session (Google
     * refused it) is counted in `failed` and the rest still go through; asking again retries it.
     * A dead connection or a busy Google is a 409 / 503 for the whole request.
     */
    syncAgenda(actor: CalendarActor): Promise<SyncResultDto> {
      return withSyncLock(actor, async () => {
        const accessToken = await openConnection(actor);
        const at = now();

        const wanted = await agenda.listFirstChoices(actor);
        const synced = await repository.listSyncedEvents(actor.id);
        const syncedBySession = new Map(
          synced.map((row) => [row.sessionId, row]),
        );
        const wantedIds = new Set(wanted.map((session) => session.id));

        // A session that is over is not worth putting into a calendar; if it was synced before,
        // it is simply left where it is.
        const toPush = wanted.filter(
          (session) => new Date(session.endsAt).getTime() > at.getTime(),
        );
        const venues = await repository.findVenueLines(
          toPush.map((session) => session.id),
        );

        const result: SyncResultDto = {
          created: 0,
          updated: 0,
          removed: 0,
          failed: 0,
        };

        for (const session of toPush) {
          const body = toGoogleEvent(session, venues.get(session.id) ?? null);
          const existing = syncedBySession.get(session.id);
          try {
            if (existing) {
              try {
                await calendar.updateEvent(
                  accessToken,
                  existing.calendarId,
                  existing.googleEventId,
                  body,
                );
                result.updated += 1;
                continue;
              } catch (error) {
                // The person deleted the event in Google: put it back.
                if (!calendar.isEventGone(error)) throw error;
              }
            }
            const googleEventId = await calendar.insertEvent(
              accessToken,
              DEFAULT_CALENDAR_ID,
              body,
            );
            try {
              await repository.saveSyncedEvent({
                userId: actor.id,
                sessionId: session.id,
                googleEventId,
                calendarId: DEFAULT_CALENDAR_ID,
              });
            } catch (error) {
              // Without the saved id the event could never be found again: undo it, so the next
              // sync does not create a second copy.
              await calendar
                .deleteEvent(accessToken, DEFAULT_CALENDAR_ID, googleEventId)
                .catch(() => undefined);
              throw error;
            }
            result.created += 1;
          } catch (error) {
            reportFailure("[calendar] sync of one session failed:", error);
            result.failed += 1;
          }
        }

        // Synced before, but no longer a first choice: removed from the agenda, made a backup, or
        // cancelled.
        for (const row of synced) {
          if (wantedIds.has(row.sessionId)) continue;
          try {
            await calendar.deleteEvent(
              accessToken,
              row.calendarId,
              row.googleEventId,
            );
            await repository.deleteSyncedEvent(actor.id, row.sessionId);
            result.removed += 1;
          } catch (error) {
            reportFailure("[calendar] removing one event failed:", error);
            result.failed += 1;
          }
        }
        return result;
      });
    },

    /**
     * Deletes from Google every event we created for the person, and forgets it. A row whose
     * delete failed stays, so asking again retries exactly those.
     */
    removeSyncedEvents(actor: CalendarActor): Promise<RemoveEventsResultDto> {
      return withSyncLock(actor, async () => {
        const accessToken = await openConnection(actor);
        const synced = await repository.listSyncedEvents(actor.id);
        const result: RemoveEventsResultDto = { removed: 0, failed: 0 };
        for (const row of synced) {
          try {
            await calendar.deleteEvent(
              accessToken,
              row.calendarId,
              row.googleEventId,
            );
            await repository.deleteSyncedEvent(actor.id, row.sessionId);
            result.removed += 1;
          } catch (error) {
            reportFailure("[calendar] removing one event failed:", error);
            result.failed += 1;
          }
        }
        return result;
      });
    },

    /**
     * Called after the person's sessions left their agenda (removed by them, or their seat was
     * cancelled): deletes the Google events we made for exactly these sessions, found by the pair
     * (user from the login, session id) -> the saved Google event id. Never throws and is quick
     * when there is nothing to delete. See removeEventsBehind.
     */
    removeSessionEvents(
      actor: CalendarActor,
      sessionIds: string[],
    ): Promise<void> {
      return removeEventsBehind(actor, () =>
        repository.listSyncedEventsOfSessions(actor.id, sessionIds),
      );
    },

    /** The same for a cancelled ticket: every session of the event left the agenda. */
    removeEventEvents(actor: CalendarActor, eventId: string): Promise<void> {
      return removeEventsBehind(actor, () =>
        repository.listSyncedEventsOfEvent(actor.id, eventId),
      );
    },

    /** Disconnecting twice is not an error: with no connection there is nothing to do. */
    async disconnect(actor: CalendarActor): Promise<void> {
      const connection = await repository.findConnection(actor.id);
      if (!connection) return;

      // Best effort: a dead token, a changed key or a Google outage must not trap the person in
      // a connection they cannot remove. Our rows go either way.
      try {
        await google.revoke(crypto.decrypt(connection.refreshTokenEncrypted));
      } catch (error) {
        reportFailure("[calendar] revoke failed:", error);
      }

      await repository.transaction(async (tx) => {
        await repository.deleteSyncedEvents(actor.id, tx);
        await repository.deleteConnection(actor.id, tx);
      });
    },
  };
}

export const calendarService = createCalendarService({
  repository: calendarRepository,
  stateStore: oauthStateStore,
  syncLock: syncLockStore,
  agenda: agendaService,
  calendar: googleCalendarClient,
  google: {
    createChecks: createAuthorizationChecks,
    buildUrl: buildGoogleAuthorizationUrl,
    exchangeCode: exchangeAuthorizationCode,
    refreshAccessToken: refreshGoogleAccessToken,
    isInvalidGrant,
    revoke: revokeGoogleToken,
  },
  crypto: { encrypt: encryptToken, decrypt: decryptToken },
});

export type CalendarService = typeof calendarService;
