/** Every page path the auth screens link to, so a route is renamed in one place. */
export const AUTH_ROUTES = {
  login: "/login",
  signup: "/signup",
  signupUser: "/signup/user",
  signupOrganizer: "/signup/organizer",
  checkEmail: "/check-email",
  verifyEmail: "/verify-email",
  setPassword: "/set-password",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
} as const;

/** Where a successful login lands. */
export const AFTER_LOGIN_ROUTE = "/dashboard";

/** Site pages shown in the shell footer. /privacy and /terms exist (features/legal); the other two do not yet. */
export const SITE_ROUTES = {
  privacy: "/privacy",
  terms: "/terms",
  organizerTerms: "/organizer-terms",
  support: "/support",
} as const;
