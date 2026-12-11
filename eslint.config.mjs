import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The test coverage report is generated (and gitignored): it is not our code.
    "coverage/**",
    // The service worker bundle written by `serwist build` (minified, generated from app/sw.ts).
    "public/sw.js",
  ]),
]);

export default eslintConfig;
