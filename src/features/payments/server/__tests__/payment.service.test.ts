import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../../../core/http/errors";
import {
  platformFeeListSchema,
  platformFeeSchema,
} from "../../schemas/platform-fee.schemas";
import type { PlatformFeeRow } from "../payment.repository";
import {
  createPaymentService,
  type PaymentServiceDeps,
} from "../payment.service";

// Empty factory: the DB client and env are never loaded.
jest.mock("../payment.repository", () => ({}));

const NOW = new Date("2026-11-23T10:00:00.000Z");
const admin = { id: "5d1c3a4b-7e8f-4a1b-9c2d-3e4f5a6b7c8d" };

function feeRow(overrides: Partial<PlatformFeeRow> = {}): PlatformFeeRow {
  return {
    id: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    currency: "INR",
    feeAmount: 5000,
    effectiveFrom: new Date("2026-11-01T00:00:00.000Z"),
    createdBy: admin.id,
    createdAt: new Date("2026-11-01T00:00:00.000Z"),
    updatedAt: new Date("2026-11-01T00:00:00.000Z"),
    createdByName: "Asha Admin",
    ...overrides,
  };
}

function setup(repo: Partial<PaymentServiceDeps["paymentRepository"]> = {}) {
  const paymentRepository = {
    findFeeInForce: jest.fn().mockResolvedValue(null),
    listFees: jest.fn().mockResolvedValue([]),
    insertFee: jest.fn().mockResolvedValue({ ok: true, id: "new-id" }),
    getFeeById: jest.fn().mockResolvedValue(feeRow()),
    deleteScheduledFee: jest.fn().mockResolvedValue(true),
    ...repo,
  } satisfies PaymentServiceDeps["paymentRepository"];
  const service = createPaymentService({ paymentRepository, now: () => NOW });
  return { service, paymentRepository };
}

describe("paymentService.listPlatformFees", () => {
  it("answers no current fee and an empty history before the first fee is set", async () => {
    const { service } = setup();

    const result = await service.listPlatformFees();

    expect(result).toEqual({ current: null, history: [] });
  });

  it("marks the row in force as current, an older one as past and a later one as scheduled", async () => {
    const current = feeRow({ id: "11111111-1111-4111-8111-111111111111" });
    const older = feeRow({
      id: "22222222-2222-4222-8222-222222222222",
      feeAmount: 4000,
      effectiveFrom: new Date("2026-10-01T00:00:00.000Z"),
    });
    const later = feeRow({
      id: "33333333-3333-4333-8333-333333333333",
      feeAmount: 6000,
      effectiveFrom: new Date("2026-12-01T00:00:00.000Z"),
    });
    const { service, paymentRepository } = setup({
      findFeeInForce: jest.fn().mockResolvedValue(current),
      listFees: jest.fn().mockResolvedValue([later, current, older]),
    });

    const result = await service.listPlatformFees();

    expect(paymentRepository.findFeeInForce).toHaveBeenCalledWith("INR", NOW);
    expect(result.current?.id).toBe(current.id);
    expect(result.history.map((fee) => [fee.feeAmount, fee.status])).toEqual([
      [6000, "scheduled"],
      [5000, "current"],
      [4000, "past"],
    ]);
  });

  it("answers exactly the documented shape and nothing from the row's other columns", async () => {
    const current = feeRow();
    const { service } = setup({
      findFeeInForce: jest.fn().mockResolvedValue(current),
      listFees: jest.fn().mockResolvedValue([current]),
    });

    const result = await service.listPlatformFees();

    expect(platformFeeListSchema.parse(result)).toEqual(result);
    expect(Object.keys(result.history[0]).sort()).toEqual(
      [
        "createdAt",
        "createdByName",
        "currency",
        "effectiveFrom",
        "feeAmount",
        "id",
        "status",
      ].sort(),
    );
  });
});

describe("paymentService.getCurrentPlatformFee", () => {
  it("answers null before the first fee is set", async () => {
    const { service } = setup();

    expect(await service.getCurrentPlatformFee()).toBeNull();
  });

  it("answers the fee in force at 'now', for INR", async () => {
    const findFeeInForce = jest.fn().mockResolvedValue(feeRow());
    const { service } = setup({ findFeeInForce });

    const result = await service.getCurrentPlatformFee();

    expect(findFeeInForce).toHaveBeenCalledWith("INR", NOW);
    expect(result).toEqual({
      currency: "INR",
      feeAmount: 5000,
      effectiveFrom: "2026-11-01T00:00:00.000Z",
    });
  });

  it("leaks nothing about who set the fee or its id", async () => {
    const { service } = setup({
      findFeeInForce: jest.fn().mockResolvedValue(feeRow()),
    });

    const result = await service.getCurrentPlatformFee();

    expect(Object.keys(result ?? {}).sort()).toEqual([
      "currency",
      "effectiveFrom",
      "feeAmount",
    ]);
  });
});

describe("paymentService.createPlatformFee", () => {
  it("adds a fee that starts now, in INR, created by the signed-in admin", async () => {
    const { service, paymentRepository } = setup();

    const fee = await service.createPlatformFee({ feeAmount: 5000 }, admin);

    expect(paymentRepository.insertFee).toHaveBeenCalledWith({
      currency: "INR",
      feeAmount: 5000,
      effectiveFrom: NOW,
      createdBy: admin.id,
    });
    expect(platformFeeSchema.parse(fee)).toEqual(fee);
    expect(fee.status).toBe("current");
  });

  it("schedules a fee for a later time and answers it as scheduled", async () => {
    const later = new Date("2026-12-01T00:00:00.000Z");
    const { service, paymentRepository } = setup({
      getFeeById: jest.fn().mockResolvedValue(feeRow({ effectiveFrom: later })),
    });

    const fee = await service.createPlatformFee(
      { feeAmount: 6000, effectiveFrom: later.toISOString() },
      admin,
    );

    expect(paymentRepository.insertFee).toHaveBeenCalledWith(
      expect.objectContaining({ effectiveFrom: later }),
    );
    expect(fee.status).toBe("scheduled");
  });

  it("lets the admin switch the fee off with 0", async () => {
    const { service, paymentRepository } = setup();

    await service.createPlatformFee({ feeAmount: 0 }, admin);

    expect(paymentRepository.insertFee).toHaveBeenCalledWith(
      expect.objectContaining({ feeAmount: 0 }),
    );
  });

  it.each([
    ["in the past", "2026-11-01T00:00:00.000Z"],
    ["exactly now", NOW.toISOString()],
  ])(
    "refuses a start %s with a 400 on effectiveFrom, and adds nothing",
    async (_label, effectiveFrom) => {
      const { service, paymentRepository } = setup();

      const error = await service
        .createPlatformFee({ feeAmount: 5000, effectiveFrom }, admin)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).details).toMatchObject({
        fieldErrors: { effectiveFrom: [expect.any(String)] },
      });
      expect(paymentRepository.insertFee).not.toHaveBeenCalled();
    },
  );

  it("answers 409 FEE_ALREADY_SCHEDULED when another fee starts at the same instant", async () => {
    const { service } = setup({
      insertFee: jest
        .fn()
        .mockResolvedValue({ ok: false, reason: "ALREADY_SCHEDULED" }),
    });

    await expect(
      service.createPlatformFee(
        { feeAmount: 5000, effectiveFrom: "2026-12-01T00:00:00.000Z" },
        admin,
      ),
    ).rejects.toMatchObject({
      constructor: ConflictError,
      code: "FEE_ALREADY_SCHEDULED",
      status: 409,
    });
  });
});

describe("paymentService.deletePlatformFee", () => {
  const feeId = "33333333-3333-4333-8333-333333333333";

  it("cancels a scheduled fee, asking the repository with the current time", async () => {
    const { service, paymentRepository } = setup();

    await expect(service.deletePlatformFee(feeId)).resolves.toBeUndefined();

    expect(paymentRepository.deleteScheduledFee).toHaveBeenCalledWith(
      feeId,
      NOW,
    );
    // Nothing to look up when the delete worked.
    expect(paymentRepository.getFeeById).not.toHaveBeenCalled();
  });

  it("answers 409 FEE_ALREADY_EFFECTIVE for a fee that has already started", async () => {
    const { service, paymentRepository } = setup({
      deleteScheduledFee: jest.fn().mockResolvedValue(false),
      getFeeById: jest.fn().mockResolvedValue(feeRow({ id: feeId })),
    });

    await expect(service.deletePlatformFee(feeId)).rejects.toMatchObject({
      constructor: ConflictError,
      code: "FEE_ALREADY_EFFECTIVE",
      status: 409,
    });
    expect(paymentRepository.getFeeById).toHaveBeenCalledWith(feeId);
  });

  it("answers 404 for a fee that does not exist", async () => {
    const { service } = setup({
      deleteScheduledFee: jest.fn().mockResolvedValue(false),
      getFeeById: jest.fn().mockResolvedValue(null),
    });

    await expect(service.deletePlatformFee(feeId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
