import Link from "next/link";
import { formatDate } from "@/src/core/format/format-date";
import {
  ActionMenu,
  Avatar,
  Badge,
  ClickableRow,
  cn,
  TablePagination,
  type ActionMenuItem,
} from "@/src/core/ui";
import {
  RESPONSIVE_ACTIONS_CELL,
  RESPONSIVE_CELL,
  RESPONSIVE_ROW,
  RESPONSIVE_TABLE,
  RESPONSIVE_TBODY,
  RESPONSIVE_THEAD,
} from "@/src/core/ui/responsive-table";
import type { UserListItemDto } from "../schemas/users.schema";
import { adminUserHref } from "../routes";
import { roleBadge, statusBadge, userFullName } from "../utils/user-display";

const TH = "px-4 py-2.5 font-semibold";

type UsersTableProps = {
  users: readonly UserListItemDto[];
  /** Users matching the filters on the whole platform. */
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** A search or filter is active, so an empty list means "no match". */
  isFiltered: boolean;
  menuItems: (user: UserListItemDto) => ActionMenuItem[];
};

/** The users list: one row per account, with a row menu of actions and paging. */
export function UsersTable({
  users,
  total,
  page,
  pageSize,
  onPageChange,
  isFiltered,
  menuItems,
}: UsersTableProps) {
  if (users.length === 0) {
    return (
      <p className="px-5 py-10 text-center text-muted">
        {isFiltered ? "No users match your search." : "No users yet."}
      </p>
    );
  }

  return (
    <>
      {/* A table from `md` up; on phones each row is a card (see responsive-table.ts). */}
      <div className="md:overflow-x-auto">
        <table className={RESPONSIVE_TABLE}>
          <thead className={RESPONSIVE_THEAD}>
            <tr>
              <th scope="col" className={TH}>
                User
              </th>
              <th scope="col" className={TH}>
                Role
              </th>
              <th scope="col" className={TH}>
                Email
              </th>
              <th scope="col" className={TH}>
                Status
              </th>
              <th scope="col" className={TH}>
                Joined
              </th>
              <th scope="col" className={TH}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className={RESPONSIVE_TBODY}>
            {users.map((user) => {
              const name = userFullName(user);
              const role = roleBadge(user.role);
              const status = statusBadge(user.status);
              return (
                <ClickableRow
                  key={user.id}
                  className={cn(RESPONSIVE_ROW, "align-middle")}
                >
                  <td className={cn(RESPONSIVE_CELL, "max-md:pr-10")}>
                    <div className="flex items-center gap-3">
                      <Avatar name={name} />
                      <div className="min-w-0">
                        <Link
                          href={adminUserHref(user.id)}
                          data-row-link
                          className={cn(
                            "font-semibold hover:underline",
                            user.status === "suspended" && "text-muted",
                          )}
                        >
                          {name}
                        </Link>
                        <p className="text-muted">{user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className={RESPONSIVE_CELL} data-label="Role">
                    <Badge tone={role.tone}>{role.label}</Badge>
                  </td>
                  <td className={RESPONSIVE_CELL} data-label="Email">
                    {user.emailVerified ? (
                      <Badge tone="success">Verified</Badge>
                    ) : (
                      <Badge tone="warning">Not verified</Badge>
                    )}
                  </td>
                  <td className={RESPONSIVE_CELL} data-label="Status">
                    <Badge tone={status.tone} className="gap-1.5">
                      <span
                        aria-hidden="true"
                        className="size-1.5 rounded-full bg-current"
                      />
                      {status.label}
                    </Badge>
                  </td>
                  <td
                    className={cn(RESPONSIVE_CELL, "md:whitespace-nowrap")}
                    data-label="Joined"
                  >
                    {formatDate(user.createdAt)}
                  </td>
                  <td className={cn(RESPONSIVE_CELL, RESPONSIVE_ACTIONS_CELL)}>
                    <ActionMenu
                      label={`Actions for ${name}`}
                      items={menuItems(user)}
                    />
                  </td>
                </ClickableRow>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePagination
        page={page}
        pageSize={pageSize}
        total={total}
        itemCount={users.length}
        onPageChange={onPageChange}
      />
    </>
  );
}
