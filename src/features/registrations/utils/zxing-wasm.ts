/**
 * Where the QR decoder (a WebAssembly file) is served from. By default the scanner library
 * downloads it from a public CDN (fastly.jsdelivr.net) the first time the camera starts. That
 * would be blocked by an enforced Content Security Policy (`connect-src 'self'`) and fails
 * offline, so the file is copied into `public/vendor/zxing/` and loaded from our own origin.
 *
 * The file MUST match the installed `zxing-wasm` version (3.1.8 at the time of writing, pulled in
 * by `@yudiel/react-qr-scanner`). When that package is upgraded, copy
 * `node_modules/.pnpm/zxing-wasm@<version>*\/node_modules/zxing-wasm/dist/reader/zxing_reader.wasm`
 * over `public/vendor/zxing/zxing_reader.wasm`.
 */
export const ZXING_WASM_URL = "/vendor/zxing/zxing_reader.wasm";

/**
 * The emscripten `locateFile` hook: the `.wasm` comes from our own origin, any other file the
 * decoder asks for keeps the library's default location (`prefix`).
 */
export function locateZxingFile(path: string, prefix: string): string {
  return path.endsWith(".wasm") ? ZXING_WASM_URL : prefix + path;
}
