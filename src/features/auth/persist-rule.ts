import {
  keyStartsWith,
  type PersistRule,
} from "@/src/core/pwa/query-persistence";
import { authQueryKeys } from "./hooks/useMe";
import { meResponseSchema } from "./schemas/auth.schemas";

/**
 * "Who is signed in" may be kept on the device. It is what lets the app open offline AS that person
 * (their name and what their role may do), instead of as an unknown visitor. It is deleted with the
 * rest of their data when the session ends.
 */
export const mePersistRule: PersistRule = {
  name: "me",
  isIdentity: true,
  matches: keyStartsWith(authQueryKeys.me),
  schema: meResponseSchema,
};
