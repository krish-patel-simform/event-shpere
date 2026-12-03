"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { Card } from "./Card";
import {
  CursorPagination,
  type CursorPaginationProps,
} from "./CursorPagination";
import { DataTable, type DataColumn } from "./DataTable";
import { ListSkeleton } from "./ListSkeleton";
import { SourceBadge, type DataSource } from "./SourceBadge";
import { StateMessage } from "./StateMessage";

type CursorListCardProps<Row> = {
  state: "ready" | "loading" | "error";
  rows: readonly Row[];
  columns: readonly DataColumn<Row>[];
  getRowKey: (row: Row) => string;
  /** The icon of the error and empty messages. */
  icon: LucideIcon;
  /** The filter controls of the bar above the list; the source badge is added on the right. */
  filters: ReactNode;
  /** `live` once the rows come from the API, `static` while they are sample data. */
  source: DataSource;
  /** The placeholder shown while loading. */
  loading: { label: string; rows: number; cells: readonly string[] };
  /** The message of a failed read; it comes with a "Try again" button. */
  error: { title: string; text: string };
  /** The message of a ready list with no rows, with an optional action (e.g. "Clear filters"). */
  empty: { title: string; text: string; action?: ReactNode };
  onRetry: () => void;
  /** The Previous / Next bar; shown under the rows when there is a page to show or to go to. */
  pagination: Omit<CursorPaginationProps, "count">;
};

/**
 * The card of a list read page by page from an API with cursors (Stripe's lists): a filter bar, then
 * the rows, a skeleton, or a message for an error or an empty list, then Previous / Next. It only
 * draws what it is given: the columns, the filters and every word come from the screen that uses it.
 */
export function CursorListCard<Row>({
  state,
  rows,
  columns,
  getRowKey,
  icon,
  filters,
  source,
  loading,
  error,
  empty,
  onRetry,
  pagination,
}: CursorListCardProps<Row>) {
  return (
    <Card flush>
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
        {filters}
        <span className="ml-auto self-center">
          <SourceBadge source={source} />
        </span>
      </div>

      {state === "loading" && <ListSkeleton {...loading} />}

      {state === "error" && (
        <StateMessage
          icon={icon}
          title={error.title}
          text={error.text}
          action={
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      )}

      {state === "ready" && rows.length === 0 && (
        <StateMessage
          icon={icon}
          title={empty.title}
          text={empty.text}
          action={empty.action}
        />
      )}

      {state === "ready" && rows.length > 0 && (
        <DataTable columns={columns} rows={rows} getRowKey={getRowKey} />
      )}

      {state === "ready" &&
        (pagination.hasPrevious || pagination.hasNext || rows.length > 0) && (
          <CursorPagination {...pagination} count={rows.length} />
        )}
    </Card>
  );
}
