import { readFileSync } from "node:fs";
import path from "node:path";
import manifest from "@/app/manifest";
import { PWA_BAR_COLORS } from "../pwa-colors";

const ROOT = process.cwd();

/** Width and height from a PNG file's header (the IHDR chunk starts at byte 16). */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(path.join(ROOT, file));
  const isPng = bytes.subarray(1, 4).toString("ascii") === "PNG";
  if (!isPng) throw new Error(`${file} is not a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("PWA manifest (PWA-1)", () => {
  const result = manifest();

  it("has the fields a browser needs to offer installation", () => {
    expect(result.name).toBe("EventSphere");
    expect(result.short_name).toBeTruthy();
    expect(result.display).toBe("standalone");
    expect(result.start_url).toBeTruthy();
  });

  it("opens on a real page inside its own scope, not on the / redirect", () => {
    expect(result.start_url).not.toBe("/");
    expect(result.start_url?.startsWith(result.scope ?? "/")).toBe(true);
  });

  it("lists the 192 and 512 icons Chrome requires", () => {
    const sizes = (result.icons ?? []).map((icon) => icon.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  });

  it("points every icon at a PNG that exists and has the declared size", () => {
    for (const icon of result.icons ?? []) {
      const [width, height] = (icon.sizes ?? "").split("x").map(Number);
      const file = path.join("public", icon.src);
      expect(pngSize(file)).toEqual({ width, height });
      expect(icon.type).toBe("image/png");
    }
  });

  it("uses valid hex colors", () => {
    const hex = /^#[0-9a-f]{6}$/i;
    expect(result.theme_color).toMatch(hex);
    expect(result.background_color).toMatch(hex);
    expect(PWA_BAR_COLORS.light).toMatch(hex);
    expect(PWA_BAR_COLORS.dark).toMatch(hex);
  });
});

describe("iOS home screen icon", () => {
  // Next adds <link rel="apple-touch-icon"> for app/apple-icon.png. iOS expects 180 x 180.
  it("is a 180 x 180 PNG", () => {
    expect(pngSize("app/apple-icon.png")).toEqual({ width: 180, height: 180 });
  });
});
