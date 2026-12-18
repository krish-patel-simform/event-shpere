import {
  NOTIFICATION_RETENTION_BATCH_SIZE,
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_RETENTION_MAX_BATCHES,
} from "../../constants";
import { createNotificationRetentionService } from "../notification-retention.service";

jest.mock("../notification.repository", () => ({ notificationRepository: {} }));

const NOW = new Date("2026-12-18T12:00:00Z");
const BATCH = NOTIFICATION_RETENTION_BATCH_SIZE;

function setup(...answers: number[]) {
  const deleteReadCreatedBefore = jest.fn();
  for (const answer of answers) {
    deleteReadCreatedBefore.mockResolvedValueOnce(answer);
  }
  deleteReadCreatedBefore.mockResolvedValue(0);
  const service = createNotificationRetentionService({
    repository: { deleteReadCreatedBefore },
    now: () => NOW,
  });
  return { service, deleteReadCreatedBefore };
}

describe("notificationRetentionService.cleanOld", () => {
  it("deletes what is READ and older than the retention: the cutoff is 90 days back", async () => {
    const { service, deleteReadCreatedBefore } = setup(5);

    await service.cleanOld();

    const [cutoff, limit] = deleteReadCreatedBefore.mock.calls[0];
    expect(NOTIFICATION_RETENTION_DAYS).toBe(90);
    expect(cutoff).toEqual(new Date("2026-09-19T12:00:00Z"));
    expect(limit).toBe(BATCH);
  });

  it("answers how many it removed", async () => {
    const { service } = setup(37);

    await expect(service.cleanOld()).resolves.toEqual({ removed: 37 });
  });

  it("answers 0 and stops after one query when nothing is old", async () => {
    const { service, deleteReadCreatedBefore } = setup(0);

    await expect(service.cleanOld()).resolves.toEqual({ removed: 0 });

    expect(deleteReadCreatedBefore).toHaveBeenCalledTimes(1);
  });

  it("goes on in pieces while each piece is full, and stops at the first short one", async () => {
    const { service, deleteReadCreatedBefore } = setup(BATCH, BATCH, 250);

    await expect(service.cleanOld()).resolves.toEqual({
      removed: BATCH * 2 + 250,
    });

    expect(deleteReadCreatedBefore).toHaveBeenCalledTimes(3);
  });

  it("stops after the most pieces one run may remove, so a big backlog never makes it run long", async () => {
    const { service, deleteReadCreatedBefore } = setup();
    deleteReadCreatedBefore.mockResolvedValue(BATCH);

    const { removed } = await service.cleanOld();

    expect(deleteReadCreatedBefore).toHaveBeenCalledTimes(
      NOTIFICATION_RETENTION_MAX_BATCHES,
    );
    expect(removed).toBe(BATCH * NOTIFICATION_RETENTION_MAX_BATCHES);
  });

  it("lets a database failure through, so the cron answers non-2xx and the failure is visible", async () => {
    const { service, deleteReadCreatedBefore } = setup();
    deleteReadCreatedBefore.mockRejectedValue(new Error("db down"));

    await expect(service.cleanOld()).rejects.toThrow("db down");
  });
});
