import "server-only";
import {
  hashPassword,
  verifyPassword,
} from "../../../core/auth/server/password";
import {
  ConflictError,
  NotFoundError,
  RateLimitError,
  ValidationError,
} from "../../../core/http/errors";
import {
  notificationService,
  type NotificationService,
  type NotifyResult,
} from "../../notifications/server";
import type {
  ChangePasswordBody,
  ChangePasswordResponseDto,
} from "../schemas/profile.schemas";
import {
  passwordChangeAttemptStore,
  type PasswordChangeAttemptStore,
} from "./password-change-attempt.store";
import {
  passwordChangeRepository,
  type PasswordChangeRepository,
} from "./password-change.repository";

const WRONG_PASSWORD = "Your current password is incorrect";

export type PasswordChangeServiceDeps = {
  passwordChangeRepository: Pick<
    PasswordChangeRepository,
    "findPasswordHash" | "changePassword"
  >;
  hashPassword: typeof hashPassword;
  verifyPassword: typeof verifyPassword;
  /** The wrong-guess limit (Redis). */
  attempts: Pick<PasswordChangeAttemptStore, "registerAttempt" | "clear">;
  /** "Your password was changed", written in the transaction of the change itself. */
  notifications: Pick<NotificationService, "notify" | "dispatch">;
};

/** The signed-in caller, as the route hands it over: both ids come from the login. */
export type PasswordChangeActor = { id: string; sessionId: string };

// A factory with injected dependencies, so tests can pass fakes instead of the real DB and Redis.
export function createPasswordChangeService(deps: PasswordChangeServiceDeps) {
  return {
    /**
     * AUTH-5: the signed-in person changes their own password. In order:
     * 1. count this attempt against the wrong-guess limit (a stolen session cannot guess);
     * 2. the current password must be right: a field error (400), NOT a 401, which the client
     *    reads as "you are logged out";
     * 3. the new password is hashed (slow, so before the transaction);
     * 4. one transaction: save it, end every OTHER sign-in (this one stays), use up old reset
     *    links, write the "password changed" notification.
     * Whose password changes comes from the login (`actor`), never from the request.
     */
    async changeMyPassword(
      actor: PasswordChangeActor,
      body: ChangePasswordBody,
      now = new Date(),
    ): Promise<ChangePasswordResponseDto> {
      const attempt = await deps.attempts.registerAttempt(actor.id);
      if (attempt.locked) {
        const minutes = Math.ceil(attempt.retryAfterSeconds / 60);
        throw new RateLimitError(
          `Too many wrong passwords. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
          attempt.retryAfterSeconds,
        );
      }

      const currentHash = await deps.passwordChangeRepository.findPasswordHash(
        actor.id,
      );
      // No password to check against: an active account always has one, so this is a gone or
      // changed account, and "not found" is the honest answer.
      if (!currentHash) throw new NotFoundError("Account not found");

      if (!(await deps.verifyPassword(currentHash, body.currentPassword))) {
        throw new ValidationError(WRONG_PASSWORD, {
          fieldErrors: { currentPassword: [WRONG_PASSWORD] },
        });
      }
      // A right password ends the guessing: forget the earlier wrong ones.
      await deps.attempts.clear(actor.id);

      const newPasswordHash = await deps.hashPassword(body.newPassword);

      // Set inside the transaction; queued after the commit.
      let notice: NotifyResult | undefined;

      const changed = await deps.passwordChangeRepository.changePassword({
        userId: actor.id,
        currentPasswordHash: currentHash,
        newPasswordHash,
        keepSessionId: actor.sessionId,
        now,
        inTransaction: async (tx) => {
          notice = await deps.notifications.notify(
            {
              userId: actor.id,
              type: "password_changed",
              title: "Your password was changed.",
              body: "If this wasn't you, reset your password again and contact support.",
            },
            tx,
          );
        },
      });
      // The password changed (or was reset) between the check and the save.
      if (!changed) {
        throw new ConflictError(
          "PASSWORD_CHANGED",
          "Your password was changed while you were doing this. Try again.",
        );
      }

      // The transaction committed: only now may the notification's jobs be queued. Never throws.
      if (notice) await deps.notifications.dispatch([notice]);
      return changed;
    },
  };
}

export type PasswordChangeService = ReturnType<
  typeof createPasswordChangeService
>;

export const passwordChangeService = createPasswordChangeService({
  passwordChangeRepository,
  hashPassword,
  verifyPassword,
  attempts: passwordChangeAttemptStore,
  notifications: notificationService,
});
