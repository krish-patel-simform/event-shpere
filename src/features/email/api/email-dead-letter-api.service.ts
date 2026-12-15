// Calls to the admin email dead letter API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks.
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import {
  emailDeadLetterDetailSchema,
  getEmailDeadLettersResponseSchema,
  retryEmailDeadLetterResponseSchema,
  type EmailDeadLetterDetailDto,
  type GetEmailDeadLettersQuery,
  type RetryEmailDeadLetterDto,
} from "../schemas/email-dead-letter.schemas";

export type ListEmailDeadLettersParams = Pick<
  GetEmailDeadLettersQuery,
  "pageSize"
> &
  Partial<Pick<GetEmailDeadLettersQuery, "page">>;

const url = (jobId: string) =>
  `/admin/email-dead-letters/${encodeURIComponent(jobId)}`;

export const emailDeadLetterApiService = {
  /** One page of the emails that failed all their attempts, newest first. */
  list({ page = 1, pageSize }: ListEmailDeadLettersParams) {
    return apiRequestPage(
      {
        method: "GET",
        url: "/admin/email-dead-letters",
        params: { page, pageSize },
      },
      getEmailDeadLettersResponseSchema,
    );
  },

  /** One failed email for its page (404 if it is no longer in the queue). */
  get(jobId: string): Promise<EmailDeadLetterDetailDto> {
    return apiRequest(
      { method: "GET", url: url(jobId) },
      emailDeadLetterDetailSchema,
    );
  },

  /**
   * Queues the email again with one attempt. The answer only says it was queued, not that it was
   * sent: if it fails again it comes back to the list. 404 if it is no longer in the queue.
   */
  retry(jobId: string): Promise<RetryEmailDeadLetterDto> {
    return apiRequest(
      { method: "POST", url: `${url(jobId)}/retry` },
      retryEmailDeadLetterResponseSchema,
    );
  },

  /** Gives up on the email and removes it from the queue (204, no body). */
  discard(jobId: string): Promise<void> {
    return apiRequest({ method: "DELETE", url: url(jobId) });
  },
};
