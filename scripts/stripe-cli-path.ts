// Where `pnpm stripe:listen` may look for the Stripe CLI.
//
// The script hands the CLI the app's Stripe secret key, so it must not run "whatever `stripe` the
// PATH finds first": a program planted in a folder other people can write to would receive the
// key. Instead the CLI is looked up in a short FIXED list of folders and started by its full path,
// and the child gets that same list as its PATH.
import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

/**
 * The folders the CLI may live in. The system ones are only writable by the administrator. The
 * last one is the current user's own `~/.local/bin` (where the CLI's install script puts it): only
 * that user can write there, and the user already owns this project and its `.env`.
 */
export function trustedBinDirs(home: string = homedir()): string[] {
  return [
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
    "/opt/homebrew/bin",
    "/snap/bin",
    join(home, ".local", "bin"),
  ];
}

/** True for a regular file the current user may run. */
export function isRunnableFile(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * The full path of the Stripe CLI, or null when it is not there.
 * - `override` (the STRIPE_CLI_PATH setting) wins when it is set: it must be an ABSOLUTE path to a
 *   runnable file. A relative path is refused, never searched for.
 * - Otherwise the first trusted folder that holds a runnable `stripe`.
 */
export function findStripeCli({
  override,
  dirs = trustedBinDirs(),
  isRunnable = isRunnableFile,
}: {
  override?: string;
  dirs?: readonly string[];
  isRunnable?: (path: string) => boolean;
} = {}): string | null {
  const wanted = override?.trim();
  if (wanted) {
    return isAbsolute(wanted) && isRunnable(wanted) ? wanted : null;
  }
  for (const dir of dirs) {
    const candidate = join(dir, "stripe");
    if (isRunnable(candidate)) return candidate;
  }
  return null;
}
