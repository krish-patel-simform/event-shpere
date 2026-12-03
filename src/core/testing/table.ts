import { screen } from "@testing-library/react";

/** The body rows of the table on screen (the header row is not counted). Test support. */
export const bodyRows = () => screen.getAllByRole("row").slice(1);
