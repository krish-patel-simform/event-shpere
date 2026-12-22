import {
  ConflictError,
  NotFoundError,
  RateLimitError,
  ValidationError,
} from "../../../../core/http/errors";
import type { DbTransaction } from "../password-change.repository";
import {
  createPasswordChangeService,
  type PasswordChangeServiceDeps,
} from "../password-change.service";

// The repository, the Redis store, argon2 and the notifications feature are replaced by fakes.
jest.mock("../password-change.repository", () => ({}));
jest.mock("../password-change-attempt.store", () => ({}));
jest.mock("../../../../core/auth/server/password", () => ({}));
jest.mock("../../../notifications/server", () => ({}));

const actor = {
  id: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  sessionId: "5d1c3a4b-7e8f-4a1b-9c2d-3e4f5a6b7c8d",
};
const now = new Date("2026-12-22T10:00:00Z");
const body = {
  currentPassword: "Old!Passw0rd",
  newPassword: "Str0ng!Passw0rd",
  confirmPassword: "Str0ng!Passw0rd",
};
const CURRENT_HASH = "stored-hash-of-the-current-password";
const NEW_HASH = "hash-of-the-new-password";
/** What the repository hands to the in-transaction hook. */
const fakeTx = {} as DbTransaction;
const notice = { id: "n1", channels: ["in_app"] as const };

function setup(
  results: {
    locked?: { retryAfterSeconds: number };
    hash?: string | null;
    passwordIsRight?: boolean;
    /** What changePassword answers: the count, or null when the stored hash moved on. */
    changed?: { otherSessionsSignedOut: number } | null;
  } = {},
) {
  const calls: string[] = [];
  const registerAttempt = jest.fn(async () => {
    calls.push("registerAttempt");
    return results.locked
      ? { locked: true as const, ...results.locked }
      : { locked: false as const };
  });
  const clear = jest.fn(async () => {
    calls.push("clear");
  });
  const findPasswordHash = jest.fn(async () => {
    calls.push("findPasswordHash");
    return results.hash === undefined ? CURRENT_HASH : results.hash;
  });
  const verifyPassword = jest.fn(async () => {
    calls.push("verifyPassword");
    return results.passwordIsRight ?? true;
  });
  const hashPassword = jest.fn(async () => {
    calls.push("hashPassword");
    return NEW_HASH;
  });
  const changePassword = jest.fn(
    async (input: { inTransaction?: (tx: DbTransaction) => Promise<void> }) => {
      calls.push("changePassword");
      if (results.changed === null) return null;
      await input.inTransaction?.(fakeTx);
      return results.changed ?? { otherSessionsSignedOut: 2 };
    },
  );
  const notify = jest.fn(async () => {
    calls.push("notify");
    return notice;
  });
  const dispatch = jest.fn(async () => {
    calls.push("dispatch");
  });

  const deps = {
    passwordChangeRepository: { findPasswordHash, changePassword },
    hashPassword,
    verifyPassword,
    attempts: { registerAttempt, clear },
    notifications: { notify, dispatch },
  } as unknown as PasswordChangeServiceDeps;

  return {
    service: createPasswordChangeService(deps),
    calls,
    registerAttempt,
    clear,
    findPasswordHash,
    verifyPassword,
    hashPassword,
    changePassword,
    notify,
    dispatch,
  };
}

describe("passwordChangeService.changeMyPassword", () => {
  it("checks the current password, saves the new hash and answers how many other sign-ins ended", async () => {
    const t = setup({ changed: { otherSessionsSignedOut: 3 } });

    const result = await t.service.changeMyPassword(actor, body, now);

    expect(result).toEqual({ otherSessionsSignedOut: 3 });
    expect(t.findPasswordHash).toHaveBeenCalledWith(actor.id);
    expect(t.verifyPassword).toHaveBeenCalledWith(
      CURRENT_HASH,
      body.currentPassword,
    );
    expect(t.hashPassword).toHaveBeenCalledWith(body.newPassword);
  });

  it("changes the password of the signed-in person only, and keeps the session in use", async () => {
    const t = setup();

    await t.service.changeMyPassword(actor, body, now);

    expect(t.changePassword).toHaveBeenCalledTimes(1);
    expect(t.changePassword).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: actor.id,
        // The new password is saved only while the verified hash is still the stored one.
        currentPasswordHash: CURRENT_HASH,
        newPasswordHash: NEW_HASH,
        keepSessionId: actor.sessionId,
        now,
      }),
    );
  });

  it("never passes a plain password to the repository", async () => {
    const t = setup();

    await t.service.changeMyPassword(actor, body, now);

    const input = JSON.stringify(t.changePassword.mock.calls[0][0]);
    expect(input).not.toContain(body.currentPassword);
    expect(input).not.toContain(body.newPassword);
  });

  it("does the steps in order: count the attempt, check the password, then hash, save, notify, dispatch", async () => {
    const t = setup();

    await t.service.changeMyPassword(actor, body, now);

    expect(t.calls).toEqual([
      "registerAttempt",
      "findPasswordHash",
      "verifyPassword",
      "clear",
      "hashPassword",
      "changePassword",
      "notify",
      "dispatch",
    ]);
  });

  describe("a wrong current password", () => {
    it("is a 400 on the currentPassword field (never a 401), and changes nothing", async () => {
      const t = setup({ passwordIsRight: false });

      const error = await t.service
        .changeMyPassword(actor, body, now)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).status).toBe(400);
      expect((error as ValidationError).details).toEqual({
        fieldErrors: {
          currentPassword: ["Your current password is incorrect"],
        },
      });
      expect(t.hashPassword).not.toHaveBeenCalled();
      expect(t.changePassword).not.toHaveBeenCalled();
      expect(t.notify).not.toHaveBeenCalled();
    });

    it("keeps counting: the wrong guesses are not forgotten", async () => {
      const t = setup({ passwordIsRight: false });

      await t.service.changeMyPassword(actor, body, now).catch(() => {});

      expect(t.registerAttempt).toHaveBeenCalledWith(actor.id);
      expect(t.clear).not.toHaveBeenCalled();
    });
  });

  describe("the wrong-guess limit", () => {
    it("refuses with a 429 and how long to wait, before it reads or checks any password", async () => {
      const t = setup({ locked: { retryAfterSeconds: 600 } });

      const error = await t.service
        .changeMyPassword(actor, body, now)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(RateLimitError);
      expect((error as RateLimitError).retryAfterSeconds).toBe(600);
      expect((error as RateLimitError).message).toBe(
        "Too many wrong passwords. Try again in 10 minutes.",
      );
      expect(t.findPasswordHash).not.toHaveBeenCalled();
      expect(t.verifyPassword).not.toHaveBeenCalled();
      expect(t.changePassword).not.toHaveBeenCalled();
    });

    it("says '1 minute' for the last minute, and rounds a part of a minute up", async () => {
      const one = setup({ locked: { retryAfterSeconds: 30 } });
      await expect(
        one.service.changeMyPassword(actor, body, now),
      ).rejects.toThrow("Try again in 1 minute.");

      const two = setup({ locked: { retryAfterSeconds: 61 } });
      await expect(
        two.service.changeMyPassword(actor, body, now),
      ).rejects.toThrow("Try again in 2 minutes.");
    });

    it("forgets the earlier wrong guesses after a right current password", async () => {
      const t = setup();

      await t.service.changeMyPassword(actor, body, now);

      expect(t.clear).toHaveBeenCalledWith(actor.id);
    });

    it("fails closed: if the limiter is down, nothing is checked or changed", async () => {
      const t = setup();
      t.registerAttempt.mockRejectedValueOnce(new Error("Redis is down"));

      await expect(
        t.service.changeMyPassword(actor, body, now),
      ).rejects.toThrow("Redis is down");
      expect(t.verifyPassword).not.toHaveBeenCalled();
      expect(t.changePassword).not.toHaveBeenCalled();
    });
  });

  it("is a 404 for an account with no password to check against, and checks nothing", async () => {
    const t = setup({ hash: null });

    await expect(
      t.service.changeMyPassword(actor, body, now),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(t.verifyPassword).not.toHaveBeenCalled();
    expect(t.changePassword).not.toHaveBeenCalled();
  });

  describe("the notification", () => {
    it("is 'password changed', for this person only, written INSIDE the transaction", async () => {
      const t = setup();

      await t.service.changeMyPassword(actor, body, now);

      expect(t.notify).toHaveBeenCalledTimes(1);
      expect(t.notify).toHaveBeenCalledWith(
        {
          userId: actor.id,
          type: "password_changed",
          title: "Your password was changed.",
          body: "If this wasn't you, reset your password again and contact support.",
        },
        // The transaction of the change itself: committed or rolled back with the new password.
        fakeTx,
      );
    });

    it("is queued only after the commit, with what notify answered", async () => {
      const t = setup();

      await t.service.changeMyPassword(actor, body, now);

      expect(t.dispatch).toHaveBeenCalledWith([notice]);
      expect(t.calls.indexOf("dispatch")).toBeGreaterThan(
        t.calls.indexOf("changePassword"),
      );
    });
  });

  describe("the password changed between the check and the save", () => {
    it("is a 409 PASSWORD_CHANGED, with no notification", async () => {
      const t = setup({ changed: null });

      const error = await t.service
        .changeMyPassword(actor, body, now)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).code).toBe("PASSWORD_CHANGED");
      expect(t.notify).not.toHaveBeenCalled();
      expect(t.dispatch).not.toHaveBeenCalled();
    });
  });

  it("does not queue anything when the transaction fails", async () => {
    const t = setup();
    t.changePassword.mockRejectedValueOnce(new Error("database is down"));

    await expect(t.service.changeMyPassword(actor, body, now)).rejects.toThrow(
      "database is down",
    );
    expect(t.dispatch).not.toHaveBeenCalled();
  });
});
