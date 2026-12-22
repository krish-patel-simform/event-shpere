/**
 * Wrong "current password" guesses allowed in a window, per account. Changing a password asks for
 * the current one, so a stolen session could otherwise be used to guess it. Same numbers as the
 * login lock (5 in 15 minutes), counted separately so it never locks the owner out of signing in.
 */
export const PASSWORD_CHANGE_MAX_ATTEMPTS = 5;
export const PASSWORD_CHANGE_WINDOW_SECONDS = 15 * 60;
