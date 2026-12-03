import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { bodyRows } from "./table";

type FilterStep = {
  /** The label of the control: "Type", "Status", "Period", "Rows per page". */
  label: string;
  /** The option to pick. */
  option: string;
  /** The WHOLE request the screen must then send: the newest page, with this filter on. */
  expected: Record<string, unknown>;
};

type StripeCursorsConfig = {
  /** What the rows are called, for the test names: "payouts", "lines". */
  noun: string;
  renderScreen: () => void;
  /** The mocked API read the screen calls. A function, because the mock is made after the imports. */
  list: () => jest.Mock;
  /** A page that has a next page and no previous one, as the API answers it. */
  firstPage: { response: unknown; rows: number; nextCursor: string };
  /** A page that has a previous page and no next one. */
  lastPage: { response: unknown; rows: number; previousCursor: string };
  /** Filter and page-size changes, applied one after the other. */
  filterSteps: readonly FilterStep[];
};

/**
 * The tests every screen that reads a Stripe list by cursor shares: Next asks for the rows OLDER
 * than the page's last row (`after`), Previous for the rows NEWER than its first row (`before`),
 * and changing a filter or the page size goes back to the newest page, because a cursor belongs to
 * the list it came from. The screen keeps its own tests for its own columns, filters and words.
 * Test support: call it inside the screen's `describe`.
 */
export function describeStripeCursors({
  noun,
  renderScreen,
  list,
  firstPage,
  lastPage,
  filterSteps,
}: StripeCursorsConfig) {
  describe("Stripe's cursors", () => {
    it(`Next asks for the ${noun} OLDER than the last one of the page (after); Previous is off on the newest page`, async () => {
      list().mockResolvedValue(firstPage.response);
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(firstPage.rows));
      expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Next" }));

      await waitFor(() =>
        expect(list()).toHaveBeenLastCalledWith(
          expect.objectContaining({
            after: firstPage.nextCursor,
            before: undefined,
          }),
        ),
      );
    });

    it(`Previous asks for the ${noun} NEWER than the first one of the page (before); Next is off on the last page`, async () => {
      list().mockResolvedValue(lastPage.response);
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(lastPage.rows));
      expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Previous" }));

      await waitFor(() =>
        expect(list()).toHaveBeenLastCalledWith(
          expect.objectContaining({
            before: lastPage.previousCursor,
            after: undefined,
          }),
        ),
      );
    });

    it("goes back to the newest page when a filter or the page size changes, because a cursor belongs to its list", async () => {
      list().mockResolvedValue(firstPage.response);
      const user = userEvent.setup();
      renderScreen();
      await waitFor(() => expect(bodyRows()).toHaveLength(firstPage.rows));

      for (const step of filterSteps) {
        await user.click(await screen.findByRole("button", { name: "Next" }));
        await user.selectOptions(
          screen.getByLabelText(step.label),
          step.option,
        );

        await waitFor(() =>
          expect(list()).toHaveBeenLastCalledWith({
            ...step.expected,
            after: undefined,
            before: undefined,
          }),
        );
      }
    });
  });
}
