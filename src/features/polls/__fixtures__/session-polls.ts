import type { PollDto } from "../schemas/poll.schemas";

// Data only the tests use: the polls of one session as GET /api/sessions/[sessionId]/polls answers
// to its manager (results are always visible to a manager, except in a draft).

/** People in the sample session room, to say how many of them voted. */
export const SAMPLE_ROOM_SIZE = 231;

type Spec = {
  id: string;
  question: string;
  type: PollDto["type"];
  status: PollDto["status"];
  /** [label, votes] per option; ignored for a draft. */
  options: [string, number][];
  /** Different people who voted. Defaults to the votes added up (single choice). */
  voters?: number;
  showResults: boolean;
  createdAt: string;
  openedAt?: string;
  closedAt?: string;
};

function poll(sessionId: string, spec: Spec): PollDto {
  const options = spec.options.map(([label], index) => ({
    id: `${spec.id}-o${index + 1}`,
    label,
    sortOrder: index,
  }));
  const voters =
    spec.voters ?? spec.options.reduce((sum, [, votes]) => sum + votes, 0);
  return {
    id: spec.id,
    sessionId,
    question: spec.question,
    type: spec.type,
    status: spec.status,
    showResults: spec.showResults,
    openedAt: spec.openedAt ?? null,
    closedAt: spec.closedAt ?? null,
    createdAt: spec.createdAt,
    options,
    myVote: [],
    results:
      spec.status === "draft"
        ? null
        : {
            voters,
            options: options.map((option, index) => ({
              optionId: option.id,
              label: option.label,
              votes: spec.options[index][1],
              percent:
                voters === 0
                  ? 0
                  : Math.round((spec.options[index][1] / voters) * 100),
            })),
          },
  };
}

export function sampleSessionPolls(sessionId: string): PollDto[] {
  return [
    poll(sessionId, {
      id: "sp-rendering",
      question: "Which rendering strategy do you use most in production?",
      type: "single_choice",
      status: "open",
      showResults: true,
      createdAt: "2026-12-03T04:30:00.000Z",
      openedAt: "2026-12-04T04:42:00.000Z",
      options: [
        ["Server-side rendering (SSR)", 76],
        ["Static generation (SSG or ISR)", 60],
        ["Client-side rendering", 33],
        ["Streaming with React Server Components", 17],
      ],
    }),
    poll(sessionId, {
      id: "sp-codebase",
      question: "How large is your team's Next.js codebase?",
      type: "single_choice",
      status: "draft",
      showResults: false,
      createdAt: "2026-12-03T05:00:00.000Z",
      options: [
        ["Under 50 routes", 0],
        ["50 to 200 routes", 0],
        ["200 to 1,000 routes", 0],
        ["Over 1,000 routes", 0],
      ],
    }),
    poll(sessionId, {
      id: "sp-caching",
      question: "Which caching layers do you use in production?",
      type: "multiple_choice",
      status: "draft",
      showResults: true,
      createdAt: "2026-12-03T05:10:00.000Z",
      options: [
        ["CDN or edge cache", 0],
        ["Incremental static regeneration", 0],
        ["Redis or a key-value store", 0],
        ["Browser cache only", 0],
        ["We don't cache", 0],
      ],
    }),
    poll(sessionId, {
      id: "sp-approuter",
      question: "Have you used the App Router?",
      type: "single_choice",
      status: "closed",
      showResults: false,
      createdAt: "2026-12-03T04:00:00.000Z",
      openedAt: "2026-12-04T04:33:00.000Z",
      closedAt: "2026-12-04T04:37:00.000Z",
      options: [
        ["Yes, in production", 121],
        ["Tried it, not in production", 54],
        ["Not yet", 29],
      ],
    }),
    poll(sessionId, {
      id: "sp-hosting",
      question: "Which hosting platforms do you deploy to?",
      type: "multiple_choice",
      status: "closed",
      showResults: true,
      createdAt: "2026-12-03T04:10:00.000Z",
      openedAt: "2026-12-04T04:38:00.000Z",
      closedAt: "2026-12-04T04:41:00.000Z",
      voters: 142,
      options: [
        ["Vercel", 98],
        ["AWS", 71],
        ["Self-hosted", 44],
        ["Cloudflare", 35],
        ["Netlify", 20],
      ],
    }),
  ];
}
