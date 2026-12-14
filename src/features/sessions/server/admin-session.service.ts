import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError } from "../../../core/http/errors";
import type {
  AdminSessionDto,
  AdminSessionsMeta,
  ListAdminSessionsQuery,
} from "../schemas/admin-sessions.schemas";
import {
  adminSessionRepository,
  type AdminSessionRepository,
  type AdminSessionRow,
} from "./admin-session.repository";
import { toMySessionDto } from "./my-session.service";

export type AdminSessionActor = Pick<CurrentUser, "id" | "permissions">;

export type AdminSessionServiceDeps = {
  repository: Pick<AdminSessionRepository, "listAll">;
};

/** A speaker's row plus the organizer; fields are picked one by one, so nothing leaves by accident. */
function toAdminSessionDto(row: AdminSessionRow): AdminSessionDto {
  return {
    ...toMySessionDto(row),
    organizer: { id: row.organizerId, name: row.organizerName },
  };
}

export function createAdminSessionService(deps: AdminSessionServiceDeps) {
  return {
    /**
     * Every session of every event, one page, filtered as the admin's "Manage sessions" page
     * asks. Only an admin may see them all (EVENT_MANAGE_ALL, the same permission as Manage
     * events): anyone else gets 403. It only reads: the admin changes nothing here, and opens a
     * session's own page to see more.
     */
    async listSessions(
      query: ListAdminSessionsQuery,
      actor: AdminSessionActor,
    ): Promise<{ items: AdminSessionDto[]; meta: AdminSessionsMeta }> {
      if (!actor.permissions.has(PERMISSION.EVENT_MANAGE_ALL)) {
        throw new ForbiddenError();
      }
      const {
        status,
        search,
        eventId,
        organizerId,
        mode,
        type,
        page,
        pageSize,
      } = query;

      const { rows, total, counts } = await deps.repository.listAll({
        status,
        // An empty search (after trim) counts as no search.
        search: search || undefined,
        eventId,
        organizerId,
        mode,
        type,
        // page/pageSize (what the caller asks) → limit/offset (what SQL needs).
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });

      return {
        items: rows.map(toAdminSessionDto),
        meta: { page, pageSize, total, counts },
      };
    },
  };
}

export type AdminSessionService = ReturnType<typeof createAdminSessionService>;

export const adminSessionService = createAdminSessionService({
  repository: adminSessionRepository,
});
