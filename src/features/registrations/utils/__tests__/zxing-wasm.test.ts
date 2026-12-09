import { locateZxingFile, ZXING_WASM_URL } from "../zxing-wasm";

describe("locateZxingFile", () => {
  it("serves the decoder's .wasm from our own origin, never a CDN", () => {
    const url = locateZxingFile(
      "zxing_reader.wasm",
      "https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.8/dist/reader/",
    );

    expect(url).toBe(ZXING_WASM_URL);
    expect(url.startsWith("/")).toBe(true);
  });

  it("leaves any other file where the library put it", () => {
    expect(locateZxingFile("helper.js", "/base/")).toBe("/base/helper.js");
  });
});
