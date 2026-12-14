import { authQueryKeys } from "../hooks/useMe";
import { mePersistRule } from "../persist-rule";

const me = {
  id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
  firstName: "Ananya",
  lastName: "Rao",
  email: "ananya@example.com",
  role: "user",
  permissions: ["REGISTRATION_VIEW_OWN"],
};

describe("mePersistRule: who is signed in, kept so the app opens offline as them", () => {
  it("names the `me` query and nothing else", () => {
    expect(mePersistRule.matches(authQueryKeys.me)).toBe(true);
    expect(mePersistRule.matches(["auth", "login"])).toBe(false);
    expect(mePersistRule.matches(["profile"])).toBe(false);
  });

  it("is the identity entry (it is not thrown away when the signed-in user is someone else)", () => {
    expect(mePersistRule.isIdentity).toBe(true);
  });

  it("accepts what GET /api/auth/me answers", () => {
    expect(mePersistRule.schema.safeParse(me).success).toBe(true);
  });

  it("rejects stored data of another shape", () => {
    expect(
      mePersistRule.schema.safeParse({ ...me, id: "not-a-uuid" }).success,
    ).toBe(false);
    expect(mePersistRule.schema.safeParse({ name: "Ananya" }).success).toBe(
      false,
    );
  });
});
