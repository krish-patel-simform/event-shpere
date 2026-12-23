import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../../core/http/errors";
import {
  PLATFORM_FEE_CURRENCY,
  type CreatePlatformFeeBody,
  type CurrentPlatformFeeDto,
  type PlatformFeeDto,
  type PlatformFeeListDto,
  type PlatformFeeListQuery,
  type PlatformFeeStatus,
} from "../schemas/platform-fee.schemas";
import { toCurrentPlatformFeeDto, toPlatformFeeDto } from "./payment.dto";
import {
  paymentRepository,
  type PaymentRepository,
} from "./payment.repository";

export type PaymentServiceDeps = {
  paymentRepository: Pick<
    PaymentRepository,
    | "findFeeInForce"
    | "listFeesPage"
    | "findNextScheduledFee"
    | "insertFee"
    | "getFeeById"
    | "deleteScheduledFee"
  >;
  /** The clock, so tests can fix "now". */
  now?: () => Date;
};

export function createPaymentService({
  paymentRepository,
  now = () => new Date(),
}: PaymentServiceDeps) {
  return {
    /**
     * Only the fee in force right now, for anyone (the route is public). Null before the first
     * fee is set. Never a scheduled fee, and never who set it.
     */
    async getCurrentPlatformFee(): Promise<CurrentPlatformFeeDto | null> {
      const inForce = await paymentRepository.findFeeInForce(
        PLATFORM_FEE_CURRENCY,
        now(),
      );
      return inForce ? toCurrentPlatformFeeDto(inForce) : null;
    },

    /**
     * One page of the fee history, newest first, with how many rows there are in all. The meta
     * also carries the fee in force and the next scheduled change, whatever page was asked for, so
     * the admin's summary never needs the whole history. The permission (PLATFORM_FEE_MANAGE) is
     * checked by the route wrapper. A page past the end is an empty page (the total says so).
     */
    async listPlatformFees(
      query: PlatformFeeListQuery,
    ): Promise<PlatformFeeListDto> {
      const at = now();
      const { page, pageSize } = query;
      const [inForce, next, { rows, total }] = await Promise.all([
        paymentRepository.findFeeInForce(PLATFORM_FEE_CURRENCY, at),
        paymentRepository.findNextScheduledFee(PLATFORM_FEE_CURRENCY, at),
        paymentRepository.listFeesPage(PLATFORM_FEE_CURRENCY, {
          // page/pageSize (what the caller asks) -> limit/offset (what SQL needs).
          limit: pageSize,
          offset: (page - 1) * pageSize,
        }),
      ]);

      const statusOf = (row: { id: string; effectiveFrom: Date }) =>
        row.id === inForce?.id
          ? "current"
          : row.effectiveFrom > at
            ? "scheduled"
            : "past";

      return {
        items: rows.map((row) => toPlatformFeeDto(row, statusOf(row))),
        meta: {
          page,
          pageSize,
          total,
          current: inForce ? toPlatformFeeDto(inForce, "current") : null,
          next: next ? toPlatformFeeDto(next, "scheduled") : null,
        },
      };
    },

    /**
     * An admin sets a new fee, now or later. Rows are only ever added, so the history stays and
     * each payment can point at the row it used. The creator comes from the access token and
     * the currency is fixed (USD): neither is read from the body.
     */
    async createPlatformFee(
      body: CreatePlatformFeeBody,
      currentUser: Pick<CurrentUser, "id">,
    ): Promise<PlatformFeeDto> {
      const at = now();
      const effectiveFrom = body.effectiveFrom
        ? new Date(body.effectiveFrom)
        : at;

      // "Now" is done by leaving the field out; a time that has passed cannot be scheduled.
      if (body.effectiveFrom && effectiveFrom <= at) {
        throw new ValidationError("Invalid request", {
          formErrors: [],
          fieldErrors: {
            effectiveFrom: [
              "Must be in the future (leave it out to start the fee now)",
            ],
          },
        });
      }

      const result = await paymentRepository.insertFee({
        currency: PLATFORM_FEE_CURRENCY,
        feeAmount: body.feeAmount,
        effectiveFrom,
        createdBy: currentUser.id,
      });
      if (!result.ok) {
        throw new ConflictError(
          "FEE_ALREADY_SCHEDULED",
          "A fee already starts at that time",
        );
      }

      const row = await paymentRepository.getFeeById(result.id);
      if (!row) throw new Error("The fee that was just added is missing");

      // Started rows are "current" only if no newer started row exists; a fee set now is the
      // newest row that has started, and a later one is scheduled.
      const status: PlatformFeeStatus =
        row.effectiveFrom > at ? "scheduled" : "current";
      return toPlatformFeeDto(row, status);
    },

    /**
     * Cancels a SCHEDULED fee (one that starts later). A fee that has started is history that
     * payments may point at, so it stays: 409 FEE_ALREADY_EFFECTIVE. The check is inside the
     * repository's DELETE, so it cannot race with the fee starting.
     */
    async deletePlatformFee(feeId: string): Promise<void> {
      const removed = await paymentRepository.deleteScheduledFee(feeId, now());
      if (removed) return;

      // Nothing was removed: either no such fee, or it has already started.
      const row = await paymentRepository.getFeeById(feeId);
      if (!row) throw new NotFoundError("Fee not found");
      throw new ConflictError(
        "FEE_ALREADY_EFFECTIVE",
        "This fee has already started and cannot be cancelled. Set a new fee instead",
      );
    },
  };
}

export type PaymentService = ReturnType<typeof createPaymentService>;

export const paymentService = createPaymentService({ paymentRepository });
