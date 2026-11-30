import { delimiter, join } from "node:path";
import {
  findStripeCli,
  isRunnableFile,
  trustedBinDirs,
} from "../stripe-cli-path";

const HOME = "/home/dev";

describe("trustedBinDirs", () => {
  it("is a fixed list: the system folders and the user's own ~/.local/bin, nothing from the PATH", () => {
    expect(trustedBinDirs(HOME)).toEqual([
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
      "/opt/homebrew/bin",
      "/snap/bin",
      "/home/dev/.local/bin",
    ]);
  });

  it("only holds absolute folders, so it can be joined into a PATH", () => {
    for (const dir of trustedBinDirs(HOME))
      expect(dir.startsWith("/")).toBe(true);
    expect(trustedBinDirs(HOME).join(delimiter)).toContain("/usr/bin");
  });
});

describe("findStripeCli", () => {
  const dirs = trustedBinDirs(HOME);
  const only =
    (...paths: string[]) =>
    (path: string) =>
      paths.includes(path);

  it("returns the full path of the first trusted folder that has it", () => {
    const found = findStripeCli({
      dirs,
      isRunnable: only("/usr/bin/stripe", join(HOME, ".local/bin/stripe")),
    });

    expect(found).toBe("/usr/bin/stripe");
  });

  it("finds a CLI installed in the user's ~/.local/bin", () => {
    const found = findStripeCli({
      dirs,
      isRunnable: only(join(HOME, ".local/bin/stripe")),
    });

    expect(found).toBe("/home/dev/.local/bin/stripe");
  });

  it("is null when no trusted folder has it, whatever else is on the machine", () => {
    expect(
      findStripeCli({ dirs, isRunnable: only("/tmp/evil/stripe") }),
    ).toBeNull();
  });

  describe("the STRIPE_CLI_PATH override", () => {
    it("is used as it is when it is an absolute path to a runnable file", () => {
      const found = findStripeCli({
        override: "/opt/tools/stripe",
        dirs,
        isRunnable: only("/opt/tools/stripe", "/usr/bin/stripe"),
      });

      expect(found).toBe("/opt/tools/stripe");
    });

    it("is refused when it is not runnable, and the folders are NOT searched instead", () => {
      const found = findStripeCli({
        override: "/opt/tools/stripe",
        dirs,
        isRunnable: only("/usr/bin/stripe"),
      });

      expect(found).toBeNull();
    });

    it("is refused when it is a relative path, even if such a file exists", () => {
      const found = findStripeCli({
        override: "./bin/stripe",
        dirs,
        isRunnable: () => true,
      });

      expect(found).toBeNull();
    });

    it("is ignored when blank", () => {
      const found = findStripeCli({
        override: "   ",
        dirs,
        isRunnable: only("/usr/bin/stripe"),
      });

      expect(found).toBe("/usr/bin/stripe");
    });
  });
});

describe("isRunnableFile", () => {
  it("is false for a path that does not exist", () => {
    expect(isRunnableFile("/definitely/not/here/stripe")).toBe(false);
  });

  it("is false for a folder", () => {
    expect(isRunnableFile("/usr")).toBe(false);
  });
});
