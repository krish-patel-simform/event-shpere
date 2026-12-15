import {
  apiRequest,
  apiRequestPage,
} from "../../../../core/api-client/base-api.service";
import {
  emailDeadLetterDetailSchema,
  getEmailDeadLettersResponseSchema,
  retryEmailDeadLetterResponseSchema,
} from "../../schemas/email-dead-letter.schemas";
import { emailDeadLetterApiService } from "../email-dead-letter-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
  apiRequestPage: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("emailDeadLetterApiService.list", () => {
  it("asks for page 1 when no page is given", () => {
    emailDeadLetterApiService.list({ pageSize: 10 });

    expect(apiRequestPage).toHaveBeenCalledWith(
      {
        method: "GET",
        url: "/admin/email-dead-letters",
        params: { page: 1, pageSize: 10 },
      },
      getEmailDeadLettersResponseSchema,
    );
  });

  it("sends the page and page size", () => {
    emailDeadLetterApiService.list({ page: 3, pageSize: 25 });

    expect(apiRequestPage).toHaveBeenCalledWith(
      expect.objectContaining({ params: { page: 3, pageSize: 25 } }),
      getEmailDeadLettersResponseSchema,
    );
  });
});

describe("emailDeadLetterApiService.get", () => {
  it("reads one failed email and parses it with the detail schema", () => {
    emailDeadLetterApiService.get("dead-42");

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/admin/email-dead-letters/dead-42" },
      emailDeadLetterDetailSchema,
    );
  });

  it("encodes the id, so it can never change the path", () => {
    emailDeadLetterApiService.get("a/b?c");

    expect(apiRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "/admin/email-dead-letters/a%2Fb%3Fc",
      }),
      emailDeadLetterDetailSchema,
    );
  });
});

describe("emailDeadLetterApiService.retry", () => {
  it("posts to the retry route with no body", () => {
    emailDeadLetterApiService.retry("dead-42");

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "POST", url: "/admin/email-dead-letters/dead-42/retry" },
      retryEmailDeadLetterResponseSchema,
    );
  });
});

describe("emailDeadLetterApiService.discard", () => {
  it("deletes the failed email and expects no body (204)", () => {
    emailDeadLetterApiService.discard("dead-42");

    expect(apiRequest).toHaveBeenCalledWith({
      method: "DELETE",
      url: "/admin/email-dead-letters/dead-42",
    });
  });
});
