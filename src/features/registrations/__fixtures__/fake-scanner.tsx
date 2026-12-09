import type { IScannerProps } from "@yudiel/react-qr-scanner";

/** Records the decoder override the real library would apply (see CheckInScanner). */
export const prepareZXingModule = jest.fn();

/**
 * Stands in for `@yudiel/react-qr-scanner`'s Scanner in tests (jsdom has no camera). Use it as
 * `jest.mock("@yudiel/react-qr-scanner", () => jest.requireActual("../../__fixtures__/fake-scanner"))`.
 * It renders buttons that act like a person holding a QR in front of the camera, and one that
 * acts like the camera failing to start.
 */
export function Scanner({
  onScan,
  onError,
}: Pick<IScannerProps, "onScan" | "onError">) {
  const show = (rawValue: string) =>
    onScan([
      {
        rawValue,
        format: "qr_code",
        boundingBox: { x: 0, y: 0, width: 10, height: 10 },
        cornerPoints: [],
      },
    ]);

  return (
    <div data-testid="camera">
      <button type="button" onClick={() => show("ES7K3Q9PX2")}>
        Show ES7K3Q9PX2
      </button>
      <button type="button" onClick={() => show("ES8M4R2NV5")}>
        Show ES8M4R2NV5
      </button>
      <button type="button" onClick={() => show("https://example.com/promo")}>
        Show a website QR
      </button>
      <button
        type="button"
        onClick={() =>
          onError?.({
            kind: "permission-denied",
            message: "Permission denied",
            cause: null,
          })
        }
      >
        Fail the camera
      </button>
    </div>
  );
}
