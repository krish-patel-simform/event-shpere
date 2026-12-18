import { apiRequest } from "../../../../core/api-client/base-api.service";
import { announcementApiService } from "../announcement-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
}));
// apiRequest is overloaded (with and without a schema); the test only needs a plain mock.
const request = apiRequest as unknown as jest.Mock;

const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";

beforeEach(() => jest.resetAllMocks());

describe("announcementApiService.send", () => {
  it("POSTs the text to the event's announcements route, with the defaults filled", async () => {
    request.mockResolvedValue({ recipients: 3 });

    await expect(
      announcementApiService.send(EVENT_ID, { title: "  Hello  " }),
    ).resolves.toEqual({ recipients: 3 });

    expect(request).toHaveBeenCalledWith(
      {
        method: "POST",
        url: `/events/${EVENT_ID}/announcements`,
        data: { title: "Hello", message: "", isUrgent: false },
      },
      expect.anything(),
    );
  });

  it("refuses a body the server would refuse, without sending it", () => {
    expect(() =>
      announcementApiService.send(EVENT_ID, { title: " " }),
    ).toThrow();

    expect(request).not.toHaveBeenCalled();
  });

  it("never sends an audience: only the title, the message and the urgent flag", () => {
    request.mockResolvedValue({ recipients: 0 });

    void announcementApiService.send(EVENT_ID, {
      title: "Hi",
      userIds: ["x"],
    } as never);

    const [config] = request.mock.calls[0];
    expect(Object.keys((config as { data: object }).data).sort()).toEqual([
      "isUrgent",
      "message",
      "title",
    ]);
  });
});
