import {
  apiRequest,
  apiRequestPage,
} from "../../../../core/api-client/base-api.service";
import {
  notificationListSchema,
  readAllResultSchema,
  unreadCountSchema,
} from "../../schemas/notification.schema";
import { notificationApiService } from "../notification-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
  apiRequestPage: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";

describe("notificationApiService", () => {
  it("reads a page of the list and parses the rows with the response schema", () => {
    notificationApiService.listMine({
      filter: "unread",
      page: 2,
      pageSize: 25,
    });

    expect(apiRequestPage).toHaveBeenCalledWith(
      {
        method: "GET",
        url: "/me/notifications",
        params: { filter: "unread", page: 2, pageSize: 25 },
      },
      notificationListSchema,
    );
  });

  it("sends no user id: the login says whose notifications these are", () => {
    notificationApiService.listMine({ filter: "all", page: 1, pageSize: 10 });

    const [config] = jest.mocked(apiRequestPage).mock.calls[0];
    expect(config.params).not.toHaveProperty("userId");
    expect(config.url).not.toMatch(/user/i);
  });

  it("reads the unread count", () => {
    notificationApiService.getUnreadCount();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/me/notifications/unread-count" },
      unreadCountSchema,
    );
  });

  it("marks one notification read, with its id in the path", () => {
    notificationApiService.markRead(ID);

    expect(apiRequest).toHaveBeenCalledWith({
      method: "PATCH",
      url: `/me/notifications/${ID}/read`,
    });
  });

  it("encodes the id so it can never change the path", () => {
    notificationApiService.markRead("../x?y=1");

    expect(apiRequest).toHaveBeenCalledWith({
      method: "PATCH",
      url: "/me/notifications/..%2Fx%3Fy%3D1/read",
    });
  });

  it("marks all read and parses how many changed", () => {
    notificationApiService.markAllRead();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "POST", url: "/me/notifications/read-all" },
      readAllResultSchema,
    );
  });
});
