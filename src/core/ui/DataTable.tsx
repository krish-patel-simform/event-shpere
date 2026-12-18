"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";

export type DataColumn<Row> = {
  /** Stable key of the column. */
  key: string;
  /** The column heading. */
  header: string;
  /** `right` aligns the heading and the cells to the right (money, counts). */
  align?: "right";
  /** What the cell shows for a row. */
  cell: (row: Row) => ReactNode;
  /** Extra classes of the cell, fixed or chosen by the row (e.g. red for a negative amount). */
  cellClassName?: string | ((row: Row) => string);
};

type DataTableProps<Row> = {
  columns: readonly DataColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row) => string;
};

/** A plain read-only table: typed columns, one header row, one row per item, scrolls sideways when narrow. */
export function DataTable<Row>({
  columns,
  rows,
  getRowKey,
}: DataTableProps<Row>) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "px-4 py-2.5 font-semibold",
                  column.align === "right" && "text-right",
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)} className="border-t border-line align-top">
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    "px-4 py-3",
                    column.align === "right" && "text-right",
                    typeof column.cellClassName === "function"
                      ? column.cellClassName(row)
                      : column.cellClassName,
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
