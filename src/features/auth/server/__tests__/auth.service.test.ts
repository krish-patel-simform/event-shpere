import {
  RateLimitError,
  UnauthorizedError,
} from "../../../../core/http/errors";
import {
  loginBodySchema,
  organizerSignupBodySchema,
  resendOtpBodySchema,
  signupResponseSchema,
  userSignupBodySchema,
} from "../../schemas/auth.schemas";
import { createAuthService, type AuthServiceDeps } from "../auth.service";

// Empty factories: the real modules (DB client, env, jsonwebtoken, Redis, Resend) are never
// loaded. The service under test gets fakes through createAuthService instead.
jest.mock("../../../../core/auth/server/auth-session", () => ({}));
jest.mock("../../../../core/auth/server/password", () => ({}));
jest.mock("../auth.repository", () => ({}));
jest.mock("../../../email/server", () => ({}));
jest.mock("../login-failure.store", () => ({}));

const activeUser = {
  id: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  firstName: "Ada",
  lastName: "Admin",
  email: "ada@example.com",
  passwordHash: "$argon2id$stored-hash",
  status: "active" as "active" | "pending" | "suspended",
};

const tokens = {
  accessToken: { token: "access", expiresAt: new Date() },
  refreshToken: { token: "refresh", expiresAt: new Date() },
};

function setup(
  user:
    | typeof activeUser
    | (Omit<typeof activeUser, "passwordHash"> & { passwordHash: null })
    | null = activeUser,
  overrides: Partial<AuthServiceDeps> = {},
) {
  const deps = {
    authRepository: {
      findUserForLogin: jest.fn().mockResolvedValue(user),
      signUpUser: jest.fn(),
      isEmailTaken: jest.fn().mockResolvedValue(false),
      signUpOrganizer: jest.fn(),
      resendOtpEmail: jest.fn(),
    },
    hashPassword: jest.fn().mockResolvedValue("$argon2id$dummy-hash"),
    verifyPassword: jest.fn().mockResolvedValue(true),
    createAuthSession: jest.fn().mockResolvedValue({ tokens, role: "admin" }),
    createEmailVerifyToken: jest.fn().mockReturnValue({
      token: "raw-verify-token/with+chars",
      tokenHash: "hashed-verify-token",
      expiresAt: new Date("2026-10-19T10:05:00.000Z"),
    }),
    createEmailOtp: jest.fn(),
    emailOtpStore: {
      save: jest.fn(),
      // No cooldown running by default; the cooldown tests make it answer false.
      claimResend: jest.fn().mockResolvedValue(true),
    },
    loginFailureStore: {
      // Not locked by default; the attempt limit tests make it answer locked.
      registerAttempt: jest.fn().mockResolvedValue({ locked: false }),
      clear: jest.fn().mockResolvedValue(undefined),
    },
    emailFilter: {
      // "Maybe" by default, so the database path runs as it did before the filter existed;
      // the filter tests make it answer false (certainly not registered).
      mightExist: jest.fn().mockResolvedValue(true),
      add: jest.fn().mockResolvedValue(undefined),
    },
    sendVerificationCodeEmail: jest.fn(),
    verificationCodeTtlMinutes: 5,
    appUrl: "http://localhost:3000",
    ...overrides,
  } satisfies AuthServiceDeps;
  return { deps, service: createAuthService(deps) };
}

const input = { email: "ada@example.com", password: "correct-password" };

describe("authService.login", () => {
  it("returns the user DTO (no permissions, no hash) and tokens for valid credentials", async () => {
    const { deps, service } = setup();

    const result = await service.login(input, "PostmanRuntime");

    expect(deps.verifyPassword).toHaveBeenCalledWith(
      activeUser.passwordHash,
      "correct-password",
    );
    expect(deps.createAuthSession).toHaveBeenCalledWith(
      activeUser.id,
      "PostmanRuntime",
    );
    expect(result.tokens).toBe(tokens);
    expect(result.user).toEqual({
      id: activeUser.id,
      firstName: "Ada",
      lastName: "Admin",
      email: "ada@example.com",
      role: "admin",
    });
  });

  it("rejects an unknown email with 401", async () => {
    const { deps, service } = setup(null);

    await expect(service.login(input, null)).rejects.toThrow(
      new UnauthorizedError("Invalid email or password"),
    );
    expect(deps.createAuthSession).not.toHaveBeenCalled();
  });

  it("gives an account without a password yet the generic 401, not a hint", async () => {
    const { deps, service } = setup({
      ...activeUser,
      passwordHash: null,
      status: "pending",
    });

    await expect(service.login(input, null)).rejects.toThrow(
      new UnauthorizedError("Invalid email or password"),
    );
    expect(deps.createAuthSession).not.toHaveBeenCalled();
  });

  it("verifies against a dummy hash for an unknown email, so the timing does not tell", async () => {
    const { deps, service } = setup(null);

    await service.login(input, null).catch(() => undefined);

    expect(deps.verifyPassword).toHaveBeenCalledTimes(1);
    expect(deps.verifyPassword).toHaveBeenCalledWith(
      "$argon2id$dummy-hash",
      "correct-password",
    );
  });

  it("verifies against a dummy hash for an account without a password, and never lets it in", async () => {
    // verifyPassword says true (default mock): the missing real hash alone must still deny.
    const { deps, service } = setup({ ...activeUser, passwordHash: null });

    await expect(service.login(input, null)).rejects.toThrow(UnauthorizedError);

    expect(deps.verifyPassword).toHaveBeenCalledWith(
      "$argon2id$dummy-hash",
      "correct-password",
    );
    expect(deps.createAuthSession).not.toHaveBeenCalled();
  });

  it("makes the dummy hash only once, however many failed logins", async () => {
    const { deps, service } = setup(null);

    await service.login(input, null).catch(() => undefined);
    await service.login(input, null).catch(() => undefined);

    expect(deps.hashPassword).toHaveBeenCalledTimes(1);
  });

  it("does not make a dummy hash when the account has a real one", async () => {
    const { deps, service } = setup();

    await service.login(input, null);

    expect(deps.hashPassword).not.toHaveBeenCalled();
  });

  it("tells a signed-up account (password, email not verified) to verify its email", async () => {
    const { deps, service } = setup({ ...activeUser, status: "pending" });

    const error = await service.login(input, null).catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 403, code: "EMAIL_NOT_VERIFIED" });
    expect(deps.createAuthSession).not.toHaveBeenCalled();
  });

  it("gives an unverified account with a wrong password the generic 401", async () => {
    const { service } = setup(
      { ...activeUser, status: "pending" },
      { verifyPassword: jest.fn().mockResolvedValue(false) },
    );

    await expect(service.login(input, null)).rejects.toThrow(UnauthorizedError);
  });

  it("rejects a wrong password with 401", async () => {
    const { deps, service } = setup(activeUser, {
      verifyPassword: jest.fn().mockResolvedValue(false),
    });

    await expect(service.login(input, null)).rejects.toThrow(
      new UnauthorizedError("Invalid email or password"),
    );
    expect(deps.createAuthSession).not.toHaveBeenCalled();
  });

  it("tells a suspended account it is suspended, only with the right password", async () => {
    const { deps, service } = setup({ ...activeUser, status: "suspended" });

    const error = await service.login(input, null).catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 403, code: "ACCOUNT_SUSPENDED" });
    expect(deps.createAuthSession).not.toHaveBeenCalled();
  });

  it("gives a suspended account with a wrong password the generic 401", async () => {
    const { service } = setup(
      { ...activeUser, status: "suspended" },
      { verifyPassword: jest.fn().mockResolvedValue(false) },
    );

    await expect(service.login(input, null)).rejects.toThrow(UnauthorizedError);
  });

  describe("attempt limit", () => {
    const lockedStore = () => ({
      registerAttempt: jest
        .fn()
        .mockResolvedValue({ locked: true, retryAfterSeconds: 600 }),
      clear: jest.fn(),
    });
    const lockedAnswer = {
      status: 429,
      code: "RATE_LIMITED",
      retryAfterSeconds: 600,
      message: "Too many login attempts. Try again later.",
    };

    it("counts the attempt under the email BEFORE the password is checked", async () => {
      const registerAttempt = jest.fn().mockResolvedValue({ locked: false });
      const verifyPassword = jest.fn().mockResolvedValue(true);
      const { service } = setup(activeUser, {
        loginFailureStore: { registerAttempt, clear: jest.fn() },
        verifyPassword,
      });

      await service.login(input, null);

      expect(registerAttempt).toHaveBeenCalledWith("ada@example.com");
      expect(registerAttempt.mock.invocationCallOrder[0]).toBeLessThan(
        verifyPassword.mock.invocationCallOrder[0],
      );
    });

    it("refuses a locked email with a 429 that says when to come back, with no lookup and no hash", async () => {
      const { deps, service } = setup(activeUser, {
        loginFailureStore: lockedStore(),
      });

      const error = await service.login(input, null).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(RateLimitError);
      expect(error).toMatchObject(lockedAnswer);
      expect(deps.authRepository.findUserForLogin).not.toHaveBeenCalled();
      expect(deps.verifyPassword).not.toHaveBeenCalled();
      expect(deps.createAuthSession).not.toHaveBeenCalled();
    });

    it("refuses a locked email with no account in exactly the same way, so the answer never reveals which exist", async () => {
      const { service } = setup(null, { loginFailureStore: lockedStore() });

      const error = await service.login(input, null).catch((e: unknown) => e);

      expect(error).toMatchObject(lockedAnswer);
    });

    it("forgets the attempts after a correct password", async () => {
      const { deps, service } = setup();

      await service.login(input, null);

      expect(deps.loginFailureStore.clear).toHaveBeenCalledWith(
        "ada@example.com",
      );
    });

    it("forgets them for a pending account that knows its password too: it is not a guesser", async () => {
      const { deps, service } = setup({ ...activeUser, status: "pending" });

      await service.login(input, null).catch(() => undefined);

      expect(deps.loginFailureStore.clear).toHaveBeenCalledWith(
        "ada@example.com",
      );
    });

    it("keeps the count after a wrong password, and for an unknown email", async () => {
      const wrong = setup(activeUser, {
        verifyPassword: jest.fn().mockResolvedValue(false),
      });
      const unknown = setup(null);

      await wrong.service.login(input, null).catch(() => undefined);
      await unknown.service.login(input, null).catch(() => undefined);

      expect(wrong.deps.loginFailureStore.clear).not.toHaveBeenCalled();
      expect(unknown.deps.loginFailureStore.clear).not.toHaveBeenCalled();
    });

    it("fails closed when the counter fails: the login fails and nobody is looked up", async () => {
      const { deps, service } = setup(activeUser, {
        loginFailureStore: {
          registerAttempt: jest
            .fn()
            .mockRejectedValue(new Error("Redis is down")),
          clear: jest.fn(),
        },
      });

      await expect(service.login(input, null)).rejects.toThrow("Redis is down");
      expect(deps.authRepository.findUserForLogin).not.toHaveBeenCalled();
      expect(deps.createAuthSession).not.toHaveBeenCalled();
    });
  });

  it("rejects an account without a role", async () => {
    const { service } = setup(activeUser, {
      createAuthSession: jest.fn().mockResolvedValue(null),
    });

    await expect(service.login(input, null)).rejects.toThrow(UnauthorizedError);
  });
});

describe("authService.signUpOrganizer", () => {
  const createdAt = new Date("2026-10-19T10:00:00.000Z");
  const newUser = {
    id: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    firstName: "Olga",
    lastName: "Organizer",
    email: "olga@acme.test",
    passwordHash: "$argon2id$dummy-hash",
    emailVerifiedAt: null,
    status: "pending" as const,
    createdAt,
    updatedAt: createdAt,
  };
  const newProfile = {
    id: "0b7c2d1e-3f4a-4b5c-8d6e-7f8091a2b3c4",
    userId: newUser.id,
    organizationName: "Acme Events",
    organizationWebsite: null,
    verifiedAt: null,
    verifiedBy: null,
    createdAt,
    updatedAt: createdAt,
  };
  const signupInput = {
    firstName: "Olga",
    lastName: "Organizer",
    email: "olga@acme.test",
    password: "Str0ng-Passw0rd!",
    confirmPassword: "Str0ng-Passw0rd!",
    organizationName: "Acme Events",
  };

  function setupSignup(overrides: Partial<AuthServiceDeps> = {}) {
    return setup(activeUser, {
      authRepository: {
        findUserForLogin: jest.fn(),
        signUpUser: jest.fn(),
        resendOtpEmail: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(false),
        signUpOrganizer: jest
          .fn()
          .mockResolvedValue({ ok: true, user: newUser, profile: newProfile }),
      },
      createEmailOtp: jest
        .fn()
        .mockReturnValue({ otp: "123456", otpHash: "hashed-otp" }),
      emailOtpStore: {
        save: jest.fn().mockResolvedValue(undefined),
        claimResend: jest.fn().mockResolvedValue(true),
      },
      sendVerificationCodeEmail: jest.fn().mockResolvedValue(undefined),
      ...overrides,
    });
  }

  it("creates the account with the password HASH, stores the code HASH, emails the code", async () => {
    const { deps, service } = setupSignup();

    const result = await service.signUpOrganizer(signupInput);

    expect(deps.hashPassword).toHaveBeenCalledWith("Str0ng-Passw0rd!");
    const repoInput = jest.mocked(deps.authRepository.signUpOrganizer).mock
      .calls[0][0];
    expect(repoInput.passwordHash).toBe("$argon2id$dummy-hash");
    expect(repoInput).not.toHaveProperty("password");
    expect(repoInput.organizationWebsite).toBeNull(); // undefined → null for the DB
    // The DB gets the link token's HASH only; the code goes to Redis, not the DB.
    expect(repoInput.verifyToken).toEqual({
      tokenHash: "hashed-verify-token",
      expiresAt: new Date("2026-10-19T10:05:00.000Z"),
    });
    expect(deps.emailOtpStore.save).toHaveBeenCalledWith(
      "olga@acme.test",
      "hashed-otp",
    );
    // The email gets the code and the RAW token in the link (URL-encoded).
    expect(deps.sendVerificationCodeEmail).toHaveBeenCalledWith({
      to: "olga@acme.test",
      firstName: "Olga",
      otp: "123456",
      verifyUrl:
        "http://localhost:3000/verify-email#token=raw-verify-token%2Fwith%2Bchars",
      expiresInMinutes: 5,
    });
    expect(result).toEqual({
      email: "olga@acme.test",
      verificationEmailSent: true,
      verificationCodeExpiresInMinutes: 5,
    });
  });

  it("never returns the password hash, the code or the verify token", async () => {
    const { service } = setupSignup();

    const body = JSON.stringify(await service.signUpOrganizer(signupInput));

    expect(body).not.toContain("argon2");
    expect(body).not.toContain("123456");
    expect(body).not.toContain("hashed-otp");
    expect(body).not.toContain("verify-token");
  });

  it("answers a known email exactly like a new one, and creates and sends nothing", async () => {
    const fresh = setupSignup();
    const known = setupSignup({
      authRepository: {
        findUserForLogin: jest.fn(),
        signUpUser: jest.fn(),
        resendOtpEmail: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(true),
        signUpOrganizer: jest.fn(),
      },
    });

    const freshAnswer = await fresh.service.signUpOrganizer(signupInput);
    const knownAnswer = await known.service.signUpOrganizer(signupInput);

    // No 409 and no difference in the body: the answer cannot tell the two apart.
    expect(knownAnswer).toEqual(freshAnswer);
    expect(signupResponseSchema.parse(knownAnswer)).toEqual(knownAnswer);
    expect(known.deps.authRepository.signUpOrganizer).not.toHaveBeenCalled();
    expect(known.deps.emailOtpStore.save).not.toHaveBeenCalled();
    expect(known.deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
  });

  it("hashes the password for a known email too, so it does not answer faster", async () => {
    const { deps, service } = setupSignup({
      authRepository: {
        findUserForLogin: jest.fn(),
        signUpUser: jest.fn(),
        resendOtpEmail: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(true),
        signUpOrganizer: jest.fn(),
      },
    });

    await service.signUpOrganizer(signupInput);

    expect(deps.hashPassword).toHaveBeenCalledWith("Str0ng-Passw0rd!");
  });

  it("answers the same and sends nothing when a parallel signup took the email first", async () => {
    const fresh = setupSignup();
    const raced = setupSignup({
      authRepository: {
        findUserForLogin: jest.fn(),
        signUpUser: jest.fn(),
        resendOtpEmail: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(false),
        signUpOrganizer: jest
          .fn()
          .mockResolvedValue({ ok: false, reason: "EMAIL_TAKEN" }),
      },
    });

    const answer = await raced.service.signUpOrganizer(signupInput);

    expect(answer).toEqual(await fresh.service.signUpOrganizer(signupInput));
    expect(raced.deps.emailOtpStore.save).not.toHaveBeenCalled();
    expect(raced.deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
  });

  it("still succeeds, with verificationEmailSent false, when the email fails", async () => {
    const { service } = setupSignup({
      sendVerificationCodeEmail: jest
        .fn()
        .mockRejectedValue(new Error("Resend down")),
    });
    jest.spyOn(console, "error").mockImplementation(() => {});

    const result = await service.signUpOrganizer(signupInput);

    expect(result.verificationEmailSent).toBe(false);
  });

  it("does not email a code that could not be stored (Redis down)", async () => {
    const { deps, service } = setupSignup({
      emailOtpStore: {
        save: jest.fn().mockRejectedValue(new Error("Redis down")),
        claimResend: jest.fn().mockResolvedValue(true),
      },
    });
    jest.spyOn(console, "error").mockImplementation(() => {});

    const result = await service.signUpOrganizer(signupInput);

    expect(deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
    expect(result.verificationEmailSent).toBe(false);
  });
});

describe("authService.signUpUser", () => {
  const createdAt = new Date("2026-10-20T10:00:00.000Z");
  const newUser = {
    id: "3f2a1b7e-8c1f-4f6e-9a59-0d6f2a1b7e10",
    firstName: "Ann",
    lastName: "Attendee",
    email: "ann@example.test",
    passwordHash: "$argon2id$dummy-hash",
    emailVerifiedAt: null,
    status: "pending" as const,
    createdAt,
    updatedAt: createdAt,
  };
  const newProfile = {
    userId: newUser.id,
    avatarUrl: null,
    phone: "555-123-4567",
    city: null,
    postalCode: null,
  };
  const userInput = {
    firstName: "Ann",
    lastName: "Attendee",
    email: "ann@example.test",
    password: "Str0ng-Passw0rd!",
    confirmPassword: "Str0ng-Passw0rd!",
    phone: "555-123-4567",
  };

  function setupUserSignup(overrides: Partial<AuthServiceDeps> = {}) {
    return setup(activeUser, {
      authRepository: {
        findUserForLogin: jest.fn(),
        resendOtpEmail: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(false),
        signUpOrganizer: jest.fn(),
        signUpUser: jest
          .fn()
          .mockResolvedValue({ ok: true, user: newUser, profile: newProfile }),
      },
      createEmailOtp: jest
        .fn()
        .mockReturnValue({ otp: "123456", otpHash: "hashed-otp" }),
      emailOtpStore: {
        save: jest.fn().mockResolvedValue(undefined),
        claimResend: jest.fn().mockResolvedValue(true),
      },
      sendVerificationCodeEmail: jest.fn().mockResolvedValue(undefined),
      ...overrides,
    });
  }

  it("stores hashes only, maps skipped fields to null, and emails code + link", async () => {
    const { deps, service } = setupUserSignup();

    const result = await service.signUpUser(userInput);

    const repoInput = jest.mocked(deps.authRepository.signUpUser).mock
      .calls[0][0];
    expect(repoInput.passwordHash).toBe("$argon2id$dummy-hash");
    expect(repoInput).not.toHaveProperty("password");
    // Only the link token's hash, never the raw token.
    expect(repoInput.verifyToken).toEqual({
      tokenHash: "hashed-verify-token",
      expiresAt: new Date("2026-10-19T10:05:00.000Z"),
    });
    // Skipped optional fields become null for the DB.
    expect(repoInput.city).toBeNull();
    expect(repoInput.postalCode).toBeNull();
    expect(deps.emailOtpStore.save).toHaveBeenCalledWith(
      "ann@example.test",
      "hashed-otp",
    );
    expect(deps.sendVerificationCodeEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "ann@example.test",
        otp: "123456",
        verifyUrl:
          "http://localhost:3000/verify-email#token=raw-verify-token%2Fwith%2Bchars",
      }),
    );
    expect(result).toEqual({
      email: "ann@example.test",
      verificationEmailSent: true,
      verificationCodeExpiresInMinutes: 5,
    });
  });

  it("stores a left-out phone as null", async () => {
    const { deps, service } = setupUserSignup();
    await service.signUpUser({ ...userInput, phone: undefined });

    const repoInput = jest.mocked(deps.authRepository.signUpUser).mock
      .calls[0][0];
    expect(repoInput.phone).toBeNull();
  });

  it("returns exactly what the response schema accepts, with no hash, code or token", async () => {
    const { service } = setupUserSignup();

    const result = await service.signUpUser(userInput);

    // The route parses with this schema: a mismatch here would be a 500 in production.
    expect(signupResponseSchema.parse(result)).toEqual(result);
    const body = JSON.stringify(result);
    expect(body).not.toContain("argon2");
    expect(body).not.toContain("123456");
    expect(body).not.toContain("verify-token");
  });

  it("answers a known email exactly like a new one, and creates and sends nothing", async () => {
    const fresh = setupUserSignup();
    const known = setupUserSignup({
      authRepository: {
        findUserForLogin: jest.fn(),
        resendOtpEmail: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(true),
        signUpOrganizer: jest.fn(),
        signUpUser: jest.fn(),
      },
    });

    const freshAnswer = await fresh.service.signUpUser(userInput);
    const knownAnswer = await known.service.signUpUser(userInput);

    // No 409 and no difference in the body: the answer cannot tell the two apart.
    expect(knownAnswer).toEqual(freshAnswer);
    expect(signupResponseSchema.parse(knownAnswer)).toEqual(knownAnswer);
    expect(known.deps.authRepository.signUpUser).not.toHaveBeenCalled();
    expect(known.deps.emailOtpStore.save).not.toHaveBeenCalled();
    expect(known.deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
  });

  it("hashes the password for a known email too, so it does not answer faster", async () => {
    const { deps, service } = setupUserSignup({
      authRepository: {
        findUserForLogin: jest.fn(),
        resendOtpEmail: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(true),
        signUpOrganizer: jest.fn(),
        signUpUser: jest.fn(),
      },
    });

    await service.signUpUser(userInput);

    expect(deps.hashPassword).toHaveBeenCalledWith("Str0ng-Passw0rd!");
  });

  it("answers the same and sends nothing when a parallel signup took the email first", async () => {
    const fresh = setupUserSignup();
    const raced = setupUserSignup({
      authRepository: {
        findUserForLogin: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(false),
        signUpOrganizer: jest.fn(),
        signUpUser: jest
          .fn()
          .mockResolvedValue({ ok: false, reason: "EMAIL_TAKEN" }),
        resendOtpEmail: jest.fn(),
      },
    });

    const answer = await raced.service.signUpUser(userInput);

    expect(answer).toEqual(await fresh.service.signUpUser(userInput));
    expect(raced.deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
  });

  it("still succeeds, with verificationEmailSent false, when the email fails", async () => {
    const { service } = setupUserSignup({
      sendVerificationCodeEmail: jest
        .fn()
        .mockRejectedValue(new Error("Resend down")),
    });
    jest.spyOn(console, "error").mockImplementation(() => {});

    const result = await service.signUpUser(userInput);

    expect(result.verificationEmailSent).toBe(false);
  });
});

describe("userSignupBodySchema", () => {
  const valid = {
    firstName: " Ann ",
    lastName: "Attendee",
    email: " Ann@Example.TEST ",
    password: "Str0ng-Passw0rd!",
    confirmPassword: "Str0ng-Passw0rd!",
    phone: "555-123-4567",
  };

  it("uses the shared rules: trims names, lowercases the email", () => {
    const body = userSignupBodySchema.parse(valid);
    expect(body.firstName).toBe("Ann");
    expect(body.email).toBe("ann@example.test");
  });

  it("accepts a signup without a phone (user_profiles.phone is nullable)", () => {
    const body = userSignupBodySchema.parse({ ...valid, phone: undefined });
    expect(body.phone).toBeUndefined();
  });

  it("ignores an avatarUrl: the photo is not part of signup", () => {
    const body = userSignupBodySchema.parse({
      ...valid,
      avatarUrl: "https://example.test/me.png",
    });
    expect(body).not.toHaveProperty("avatarUrl");
  });

  it("rejects a mismatch, a bad phone and a too-long city", () => {
    for (const bad of [
      { confirmPassword: "Other-Passw0rd!" },
      { phone: "abc" },
      { city: "x".repeat(101) },
    ]) {
      expect(userSignupBodySchema.safeParse({ ...valid, ...bad }).success).toBe(
        false,
      );
    }
  });
});

describe("organizerSignupBodySchema", () => {
  const valid = {
    firstName: "  Olga ",
    lastName: "Organizer",
    email: " Olga@Acme.TEST ",
    password: "Str0ng-Passw0rd!",
    confirmPassword: "Str0ng-Passw0rd!",
    organizationName: "Acme Events",
  };

  it("trims names and lowercases the email", () => {
    const body = organizerSignupBodySchema.parse(valid);
    expect(body.firstName).toBe("Olga");
    expect(body.email).toBe("olga@acme.test");
  });

  it("rejects a weak password, a mismatch, a blank name and a non-http website", () => {
    for (const bad of [
      { password: "weakpass", confirmPassword: "weakpass" },
      { confirmPassword: "Other-Passw0rd!" },
      { firstName: "   " },
      { organizationWebsite: "javascript:alert(1)" },
    ]) {
      expect(
        organizerSignupBodySchema.safeParse({ ...valid, ...bad }).success,
      ).toBe(false);
    }
  });
});

describe("loginBodySchema", () => {
  it("trims and lowercases the email", () => {
    expect(
      loginBodySchema.parse({ email: "  Ada@Example.COM ", password: "x" })
        .email,
    ).toBe("ada@example.com");
  });

  it("rejects an invalid email and an empty password", () => {
    expect(
      loginBodySchema.safeParse({ email: "nope", password: "" }).success,
    ).toBe(false);
  });
});

describe("authService.resendOtp", () => {
  const pendingUser = {
    id: "3f2a1b7e-8c1f-4f6e-9a59-0d6f2a1b7e10",
    email: "ann@example.test",
    firstName: "Ann",
  };
  const now = new Date("2026-10-20T10:00:00.000Z");

  function setupResend(
    resendResult:
      | { ok: true; user: typeof pendingUser }
      | { ok: false; reason: "USER_NOT_EXIST" } = {
      ok: true,
      user: pendingUser,
    },
    overrides: Partial<AuthServiceDeps> = {},
  ) {
    return setup(activeUser, {
      authRepository: {
        findUserForLogin: jest.fn(),
        signUpUser: jest.fn(),
        signUpOrganizer: jest.fn(),
        isEmailTaken: jest.fn(),
        resendOtpEmail: jest.fn().mockResolvedValue(resendResult),
      },
      createEmailOtp: jest
        .fn()
        .mockReturnValue({ otp: "123456", otpHash: "hashed-otp" }),
      emailOtpStore: {
        save: jest.fn().mockResolvedValue(undefined),
        claimResend: jest.fn().mockResolvedValue(true),
      },
      sendVerificationCodeEmail: jest.fn().mockResolvedValue(undefined),
      ...overrides,
    });
  }

  it("saves a new link (as a hash), a new code in Redis, and emails the code with the new link", async () => {
    const { deps, service } = setupResend();

    await service.resendOtp({ email: pendingUser.email }, now);

    // The link token is created for this moment; only its hash goes to the repository.
    expect(deps.createEmailVerifyToken).toHaveBeenCalledWith(now);
    expect(deps.authRepository.resendOtpEmail).toHaveBeenCalledWith({
      email: pendingUser.email,
      verifyToken: {
        tokenHash: "hashed-verify-token",
        expiresAt: new Date("2026-10-19T10:05:00.000Z"),
      },
      now,
    });
    expect(deps.emailOtpStore.save).toHaveBeenCalledWith(
      pendingUser.email,
      "hashed-otp",
    );
    expect(deps.sendVerificationCodeEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: pendingUser.email,
        firstName: "Ann",
        otp: "123456",
        verifyUrl:
          "http://localhost:3000/verify-email#token=raw-verify-token%2Fwith%2Bchars",
      }),
    );
  });

  it("does nothing for an email with no pending account, and still answers the same", async () => {
    const { deps, service } = setupResend({
      ok: false,
      reason: "USER_NOT_EXIST",
    });

    await expect(
      service.resendOtp({ email: "nobody@example.test" }, now),
    ).resolves.toBeUndefined();

    expect(deps.emailOtpStore.save).not.toHaveBeenCalled();
    expect(deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
  });

  it("answers the same (nothing) for a pending account as for an unknown one", async () => {
    const found = setupResend();
    const missing = setupResend({ ok: false, reason: "USER_NOT_EXIST" });

    const foundAnswer = await found.service.resendOtp(
      { email: pendingUser.email },
      now,
    );
    const missingAnswer = await missing.service.resendOtp(
      { email: "nobody@example.test" },
      now,
    );

    expect(foundAnswer).toBeUndefined();
    expect(missingAnswer).toBe(foundAnswer);
  });

  describe("cooldown", () => {
    const refusing = () =>
      setupResend(undefined, {
        emailOtpStore: {
          save: jest.fn().mockResolvedValue(undefined),
          claimResend: jest.fn().mockResolvedValue(false),
        },
      });

    it("a resend inside the cooldown does nothing: no new link, no new code, no email", async () => {
      const { deps, service } = refusing();

      await service.resendOtp({ email: pendingUser.email }, now);

      expect(deps.emailOtpStore.claimResend).toHaveBeenCalledWith(
        pendingUser.email,
      );
      expect(deps.createEmailVerifyToken).not.toHaveBeenCalled();
      expect(deps.authRepository.resendOtpEmail).not.toHaveBeenCalled();
      expect(deps.emailOtpStore.save).not.toHaveBeenCalled();
      expect(deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
    });

    it("answers a refused resend exactly like a sent one, so nothing is revealed", async () => {
      const sent = setupResend();
      const refused = refusing();

      const sentAnswer = await sent.service.resendOtp(
        { email: pendingUser.email },
        now,
      );
      const refusedAnswer = await refused.service.resendOtp(
        { email: pendingUser.email },
        now,
      );

      expect(refusedAnswer).toBeUndefined();
      expect(refusedAnswer).toBe(sentAnswer);
    });

    it("is checked before anything else, and also for an address with no account", async () => {
      const { deps, service } = setupResend({
        ok: false,
        reason: "USER_NOT_EXIST",
      });

      await service.resendOtp({ email: "nobody@example.test" }, now);

      // The same quiet path for every address: the cooldown cannot be used to probe accounts.
      expect(deps.emailOtpStore.claimResend).toHaveBeenCalledWith(
        "nobody@example.test",
      );
      const claimed = jest.mocked(deps.emailOtpStore.claimResend).mock
        .invocationCallOrder[0];
      const looked = jest.mocked(deps.authRepository.resendOtpEmail).mock
        .invocationCallOrder[0];
      expect(claimed).toBeLessThan(looked);
    });

    it("when Redis is down it fails and sends nothing (an unchecked resend would be a mail cannon)", async () => {
      const { deps, service } = setupResend(undefined, {
        emailOtpStore: {
          save: jest.fn().mockResolvedValue(undefined),
          claimResend: jest.fn().mockRejectedValue(new Error("Redis down")),
        },
      });

      await expect(
        service.resendOtp({ email: pendingUser.email }, now),
      ).rejects.toThrow("Redis down");

      expect(deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
    });
  });

  it("only the LATEST code works: every request overwrites the code saved before it", async () => {
    const { deps, service } = setupResend(undefined, {
      createEmailOtp: jest
        .fn()
        .mockReturnValueOnce({ otp: "111111", otpHash: "hash-of-first" })
        .mockReturnValueOnce({ otp: "222222", otpHash: "hash-of-second" }),
    });

    await service.resendOtp({ email: pendingUser.email }, now);
    await service.resendOtp({ email: pendingUser.email }, now);

    // Same Redis key both times (the email), so the second save replaces the first.
    const saves = jest.mocked(deps.emailOtpStore.save).mock.calls;
    expect(saves).toEqual([
      [pendingUser.email, "hash-of-first"],
      [pendingUser.email, "hash-of-second"],
    ]);
  });

  it("sends the email only AFTER the new link is saved", async () => {
    const { deps, service } = setupResend();

    await service.resendOtp({ email: pendingUser.email }, now);

    const saved = jest.mocked(deps.authRepository.resendOtpEmail).mock
      .invocationCallOrder[0];
    const sent = jest.mocked(deps.sendVerificationCodeEmail).mock
      .invocationCallOrder[0];
    expect(saved).toBeLessThan(sent);
  });

  it("does not fail the request when the email cannot be sent, and never logs the code", async () => {
    const { service } = setupResend(undefined, {
      sendVerificationCodeEmail: jest
        .fn()
        .mockRejectedValue(new Error("Resend is down")),
    });
    const log = jest.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      service.resendOtp({ email: pendingUser.email }, now),
    ).resolves.toBeUndefined();

    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain("Resend is down");
    expect(logged).not.toContain("123456");
    log.mockRestore();
  });
});

describe("authService with the email filter", () => {
  const createdAt = new Date("2026-10-20T10:00:00.000Z");
  const newUser = {
    id: "3f2a1b7e-8c1f-4f6e-9a59-0d6f2a1b7e10",
    firstName: "Ann",
    lastName: "Attendee",
    email: "ann@example.test",
    passwordHash: "$argon2id$dummy-hash",
    emailVerifiedAt: null,
    status: "pending" as const,
    createdAt,
    updatedAt: createdAt,
  };
  const userInput = {
    firstName: "Ann",
    lastName: "Attendee",
    email: "ann@example.test",
    password: "Str0ng-Passw0rd!",
    confirmPassword: "Str0ng-Passw0rd!",
    phone: "555-123-4567",
  };

  function setupFiltered(
    mightExist: boolean,
    signUpResult: unknown = { ok: true, user: newUser, profile: {} },
  ) {
    return setup(activeUser, {
      emailFilter: {
        mightExist: jest.fn().mockResolvedValue(mightExist),
        add: jest.fn().mockResolvedValue(undefined),
      },
      authRepository: {
        findUserForLogin: jest.fn().mockResolvedValue(activeUser),
        resendOtpEmail: jest.fn(),
        isEmailTaken: jest.fn().mockResolvedValue(false),
        signUpOrganizer: jest.fn(),
        signUpUser: jest.fn().mockResolvedValue(signUpResult),
      },
      createEmailOtp: jest
        .fn()
        .mockReturnValue({ otp: "123456", otpHash: "hashed-otp" }),
      emailOtpStore: {
        save: jest.fn().mockResolvedValue(undefined),
        claimResend: jest.fn().mockResolvedValue(true),
      },
      sendVerificationCodeEmail: jest.fn().mockResolvedValue(undefined),
    });
  }

  describe("login", () => {
    it("skips the database lookup for an email that is certainly not registered, but still runs the dummy password check", async () => {
      const { deps, service } = setupFiltered(false);

      await expect(service.login(input, null)).rejects.toThrow(
        new UnauthorizedError("Invalid email or password"),
      );

      expect(deps.authRepository.findUserForLogin).not.toHaveBeenCalled();
      // The timing must not tell "unknown" from "wrong password": argon2 still runs once.
      expect(deps.hashPassword).toHaveBeenCalledTimes(1);
      expect(deps.verifyPassword).toHaveBeenCalledTimes(1);
      expect(deps.createAuthSession).not.toHaveBeenCalled();
    });

    it("does the normal lookup when the filter says maybe", async () => {
      const { deps, service } = setupFiltered(true);

      await service.login(input, null);

      expect(deps.authRepository.findUserForLogin).toHaveBeenCalledWith(
        input.email,
      );
    });
  });

  describe("signUpUser", () => {
    it("skips the duplicate-email query when the filter says certainly new, and adds the email after the commit", async () => {
      const { deps, service } = setupFiltered(false);

      await service.signUpUser(userInput);

      expect(deps.authRepository.isEmailTaken).not.toHaveBeenCalled();
      expect(deps.authRepository.signUpUser).toHaveBeenCalledTimes(1);
      expect(deps.emailFilter.add).toHaveBeenCalledWith(newUser.email);
    });

    it("asks the database when the filter says maybe", async () => {
      const { deps, service } = setupFiltered(true);

      await service.signUpUser(userInput);

      expect(deps.authRepository.isEmailTaken).toHaveBeenCalledWith(
        userInput.email,
      );
    });

    it("answers a known email like a new one, creates nothing and adds nothing", async () => {
      const { deps, service } = setupFiltered(true);
      jest.mocked(deps.authRepository.isEmailTaken).mockResolvedValue(true);

      await service.signUpUser(userInput);

      expect(deps.authRepository.signUpUser).not.toHaveBeenCalled();
      expect(deps.emailFilter.add).not.toHaveBeenCalled();
    });

    it("still ends in the duplicate answer when the filter was wrong and the INSERT conflicts", async () => {
      // The filter said "certainly new", a parallel signup won: ON CONFLICT is the real guard.
      const { deps, service } = setupFiltered(false, {
        ok: false,
        reason: "EMAIL_TAKEN",
      });

      await expect(service.signUpUser(userInput)).resolves.toBeDefined();

      expect(deps.emailFilter.add).not.toHaveBeenCalled();
      expect(deps.sendVerificationCodeEmail).not.toHaveBeenCalled();
    });
  });
});

describe("resendOtpBodySchema", () => {
  it("takes only an email, trimmed and lowercased", () => {
    expect(resendOtpBodySchema.parse({ email: "  Ann@Example.TEST " })).toEqual(
      {
        email: "ann@example.test",
      },
    );
  });

  it("rejects a missing or invalid email", () => {
    expect(resendOtpBodySchema.safeParse({}).success).toBe(false);
    expect(
      resendOtpBodySchema.safeParse({ email: "not-an-email" }).success,
    ).toBe(false);
  });
});
