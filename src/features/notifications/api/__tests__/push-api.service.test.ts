import { apiRequest } from "../../../../core/api-client/base-api.service";
import {
  pushDeviceSchema,
  pushStatusSchema,
} from "../../schemas/push-subscription.schema";
import { pushApiService } from "../push-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  keys: { p256dh: `B${"a".repeat(85)}-`, auth: "Zx_".repeat(7) + "Q" },
};

describe("pushApiService", () => {
  it("reads the status and parses it with the response schema", () => {
    pushApiService.getStatus();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/me/push-subscriptions" },
      pushStatusSchema,
    );
  });

  it("sends the browser's subscription and parses the device that comes back", () => {
    pushApiService.subscribe(subscription);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "POST", url: "/me/push-subscriptions", data: subscription },
      pushDeviceSchema,
    );
  });

  it("sends no user id: the login says whose device this is", () => {
    pushApiService.subscribe(subscription);

    const [config] = jest.mocked(apiRequest).mock.calls[0];
    expect(JSON.stringify(config.data)).not.toMatch(/userId/i);
    expect(config.url).not.toMatch(/user/i);
  });

  it("checks the body before sending: a bad subscription never leaves the browser", () => {
    expect(() =>
      pushApiService.subscribe({
        endpoint: "http://insecure.example/x",
        keys: subscription.keys,
      }),
    ).toThrow();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("removes one device, with its id in the path", () => {
    pushApiService.remove(ID);

    expect(apiRequest).toHaveBeenCalledWith({
      method: "DELETE",
      url: `/me/push-subscriptions/${ID}`,
    });
  });
});
