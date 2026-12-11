import type { Metadata } from "next";
import { Suspense } from "react";
import {
  PublicEventDetail,
  PublicEventDetailSkeleton,
  publicEventDetailSchema,
} from "@/src/features/events";
import {
  findPublicEvent,
  getEventMetadata,
} from "@/src/features/events/server";

// The title, description and Open Graph / Twitter tags of THIS event, for the browser tab and for
// the preview card of a shared link. The crawlers behind those cards do not run JavaScript, so
// the tags have to come from the server (this function), not from the client component below.
// Next waits for it before it answers a crawler such as facebookexternalhit.
export async function generateMetadata(
  props: PageProps<"/events/[slug]">,
): Promise<Metadata> {
  const { slug } = await props.params;
  return getEventMetadata(slug);
}

// DISC-1: public, anyone (guests too) can open a published event.
export default function EventPage(props: PageProps<"/events/[slug]">) {
  return (
    // params is request data: with cacheComponents it must be read inside Suspense.
    <Suspense fallback={<PublicEventDetailSkeleton />}>
      <EventSection params={props.params} />
    </Suspense>
  );
}

async function EventSection({
  params,
}: Pick<PageProps<"/events/[slug]">, "params">) {
  const { slug } = await params;
  // The same lookup generateMetadata made above (React `cache`: one database + CMS read per
  // request, shared). The client component starts from it instead of calling the API again.
  // null = not a public event (a draft, an unknown or a badly formed slug) or the server failed:
  // then no initial data is passed, and the component asks the API, which answers 404 or the
  // error the component already shows. The parse is the API's own contract (one shape).
  const event = await findPublicEvent(slug);
  return (
    <PublicEventDetail
      slug={slug}
      initialEvent={event ? publicEventDetailSchema.parse(event) : undefined}
    />
  );
}
