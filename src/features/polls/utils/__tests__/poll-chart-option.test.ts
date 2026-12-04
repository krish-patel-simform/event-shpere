import type { ChartPalette } from "@/src/core/charts/chart-palette";
import {
  buildPollChartOption,
  chartsFor,
  sliceDotClass,
  validChart,
} from "../poll-chart-option";

const palette: ChartPalette = {
  brand: "rgb(0, 0, 255)",
  warning: "rgb(255, 165, 0)",
  success: "rgb(0, 128, 0)",
  danger: "rgb(255, 0, 0)",
  muted: "rgb(120, 120, 120)",
  line: "rgb(220, 220, 220)",
  foreground: "rgb(0, 0, 0)",
  surface: "rgb(255, 255, 255)",
};

const results = {
  voters: 10,
  options: [
    { optionId: "a", label: "Alpha", votes: 7, percent: 70 },
    { optionId: "b", label: "Beta", votes: 3, percent: 30 },
  ],
};

describe("chartsFor / validChart", () => {
  it("offers pie and donut for single choice only", () => {
    expect(chartsFor("single_choice")).toEqual(["bar", "pie", "donut"]);
    expect(chartsFor("multiple_choice")).toEqual(["bar"]);
  });

  it("falls back to bars when the chosen chart does not suit the poll", () => {
    expect(validChart("multiple_choice", "pie")).toBe("bar");
    expect(validChart("single_choice", "donut")).toBe("donut");
  });
});

describe("buildPollChartOption", () => {
  it("draws horizontal bars of the percent, with the first option on top", () => {
    const option = buildPollChartOption(results, "bar", palette);
    const [series] = option.series as { type: string; data: number[] }[];

    expect(series.type).toBe("bar");
    // Reversed: a horizontal bar chart draws its first category at the bottom.
    expect(series.data).toEqual([30, 70]);
    expect(option.yAxis).toMatchObject({ data: ["Beta", "Alpha"] });
    expect(option.xAxis).toMatchObject({ min: 0, max: 100 });
  });

  it("draws a pie as full slices of the votes", () => {
    const [series] = buildPollChartOption(results, "pie", palette).series as {
      type: string;
      radius: string[];
      data: { value: number }[];
    }[];

    expect(series.type).toBe("pie");
    expect(series.radius[0]).toBe("0%");
    expect(series.data.map((slice) => slice.value)).toEqual([7, 3]);
  });

  it("draws a donut as a pie with a hole", () => {
    const [series] = buildPollChartOption(results, "donut", palette).series as {
      radius: string[];
    }[];
    expect(series.radius[0]).not.toBe("0%");
  });

  it("gives each option its own colour from the theme", () => {
    const [series] = buildPollChartOption(results, "pie", palette).series as {
      data: { itemStyle: { color: string } }[];
    }[];
    expect(series.data.map((slice) => slice.itemStyle.color)).toEqual([
      palette.brand,
      palette.success,
    ]);
    expect(sliceDotClass(0)).toBe("bg-brand");
    expect(sliceDotClass(6)).toBe("bg-brand");
  });
});
