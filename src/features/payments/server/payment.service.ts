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
    | "listFees"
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
     * The fee in force and the whole history, newest first. The permission
     * (PLATFORM_FEE_MANAGE) is checked by the route wrapper.
     */
    async listPlatformFees(): Promise<PlatformFeeListDto> {
      const at = now();
      const [inForce, rows] = await Promise.all([
        paymentRepository.findFeeInForce(PLATFORM_FEE_CURRENCY, at),
        paymentRepository.listFees(PLATFORM_FEE_CURRENCY),
      ]);

      const statusOf = (row: { id: string; effectiveFrom: Date }) =>
        row.id === inForce?.id
          ? "current"
          : row.effectiveFrom > at
            ? "scheduled"
            : "past";

      return {
        current: inForce ? toPlatformFeeDto(inForce, "current") : null,
        history: rows.map((row) => toPlatformFeeDto(row, statusOf(row))),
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
