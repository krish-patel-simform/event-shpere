import fs from "node:fs";
import path from "node:path";

// The signed-in top bar is `sticky top-0 h-16` (4rem). A side panel that sticks while the page
// scrolls must stop BELOW it: `lg:sticky lg:top-20` (4rem for the bar + 1rem of space). A smaller
// top (the old `top-4`) slid the panel under the bar, where it was covered. Plain Tailwind classes
// on purpose: no custom CSS that a stale dev server could fail to compile.

const SRC = path.resolve(__dirname, "../../..");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__tests__" || entry.name === "node_modules"
        ? []
        : sourceFiles(full);
    }
    return /\.tsx$/.test(entry.name) ? [full] : [];
  });
}

const files = sourceFiles(SRC);
const read = (file: string) => fs.readFileSync(file, "utf8");
const relative = (file: string) => path.relative(SRC, file);

describe("sticky side panels and the top bar", () => {
  const stickyFiles = files.filter((file) => read(file).includes("lg:sticky"));

  it("finds the sticky panels (the check is not empty)", () => {
    expect(stickyFiles.length).toBeGreaterThanOrEqual(9);
  });

  it.each(stickyFiles.map((file) => [relative(file), file]))(
    "%s: every lg:sticky panel stops below the top bar (lg:top-20)",
    (_name, file) => {
      const text = read(file);
      const stickyCount = (text.match(/lg:sticky/g) ?? []).length;
      const belowBarCount = (text.match(/lg:sticky lg:top-20\b/g) ?? []).length;

      expect(belowBarCount).toBe(stickyCount);
      // The offsets that put a panel under the bar, and the custom class that did not compile.
      expect(text).not.toMatch(/lg:top-(4|6)\b/);
      expect(text).not.toContain("top-below-header");
    },
  );

  it("the top bar is 4rem tall (h-16), so top-20 is exactly the bar plus 1rem", () => {
    const shell = read(
      path.join(SRC, "features/dashboard/components/DashboardShell.tsx"),
    );

    expect(shell).toMatch(/<header className="sticky top-0 [^"]*\bh-16\b/);
    // Tailwind: h-16 = 16 x 0.25rem = 4rem; top-20 = 20 x 0.25rem = 5rem = 4rem + 1rem.
    expect(16 * 0.25 + 1).toBe(20 * 0.25);
  });
});
