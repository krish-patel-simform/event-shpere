import Link from "next/link";
import {
  GOOGLE_PERMISSIONS_URL,
  LEGAL_APP_NAME,
  LEGAL_CONTACT_EMAIL,
  LEGAL_ROUTES,
  TERMS_LAST_UPDATED,
} from "../constants";
import { LegalPage, LegalSection } from "./LegalPage";

/**
 * The terms of service for everyone who uses the site. Organizers also accept their own terms
 * (the /organizer-terms page the signup form links to); this page covers the rules for all.
 */
export function TermsOfService() {
  return (
    <LegalPage
      title="Terms of service"
      lastUpdated={TERMS_LAST_UPDATED}
      summary={`These are the rules for using ${LEGAL_APP_NAME}. In short: keep your account safe, be honest and respectful, and follow the event rules. By using the site you agree to them.`}
    >
      <LegalSection id="accept" title="Agreeing to these terms">
        <p>
          By creating an account or using {LEGAL_APP_NAME}, you agree to these
          terms and to our{" "}
          <Link href={LEGAL_ROUTES.privacy}>Privacy policy</Link>. If you do not
          agree, please do not use the service.
        </p>
      </LegalSection>

      <LegalSection id="service" title="What the service does">
        <p>
          {LEGAL_APP_NAME} helps people find events, register for them, follow a
          schedule, vote in live polls and get updates, and helps organizers run
          those events. Events are created and run by their organizers, not by{" "}
          {LEGAL_APP_NAME}.
        </p>
      </LegalSection>

      <LegalSection id="accounts" title="Your account">
        <ul>
          <li>Give correct information and keep it up to date.</li>
          <li>
            Keep your password private. You are responsible for what happens
            under your account, so tell us at once if you think someone else has
            used it.
          </li>
          <li>
            Some accounts (organizers, speakers) are created by an administrator
            or an organizer and you finish them from an emailed link. That link
            is for you only; do not share it.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="use" title="Using the service properly">
        <p>You agree not to:</p>
        <ul>
          <li>break the law or the rights of other people;</li>
          <li>
            try to get into accounts, data or systems that are not yours, or to
            disturb the service (for example with automated floods of requests);
          </li>
          <li>
            post content that is false, abusive, hateful or that you have no
            right to share;
          </li>
          <li>
            vote more than the poll allows, share ticket codes, or otherwise
            cheat an event’s rules.
          </li>
        </ul>
        <p>
          We may limit or suspend an account that breaks these rules, and we may
          remove content that does.
        </p>
      </LegalSection>

      <LegalSection id="tickets" title="Tickets, payments and refunds">
        <ul>
          <li>
            Free registrations are confirmed straight away, as long as seats are
            left.
          </li>
          <li>
            Paid tickets are paid on Stripe’s secure page. A paid registration
            is confirmed once Stripe confirms the payment.
          </li>
          <li>
            Prices, seat limits and refund rules are set by the organizer and
            shown before you pay. If an event or session is cancelled, the
            organizer’s refund rules and the receipt in your payment history
            tell you what you get back.
          </li>
          <li>
            The organizer, not {LEGAL_APP_NAME}, is responsible for delivering
            their event.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="organizers" title="If you are an organizer or speaker">
        <p>
          You are responsible for the events, sessions and content you publish
          and for the accuracy of what you say about them. You agree to treat
          attendees’ personal data only as needed to run your event, and to keep
          it private. Organizers also accept the organizer terms shown on their
          sign-up form.
        </p>
      </LegalSection>

      <LegalSection id="google" title="Google Calendar connection">
        <p>
          Connecting Google Calendar is optional. If you connect it, you let{" "}
          {LEGAL_APP_NAME} create, change and delete the calendar events it
          makes for your agenda, as described in the{" "}
          <Link href={`${LEGAL_ROUTES.privacy}#google`}>Privacy policy</Link>.
          You can stop at any time with the Disconnect button or on{" "}
          <a href={GOOGLE_PERMISSIONS_URL} rel="noopener noreferrer">
            your Google account permissions page
          </a>
          . Google’s own terms apply to your use of Google services.
        </p>
      </LegalSection>

      <LegalSection id="content" title="Content and ownership">
        <p>
          The {LEGAL_APP_NAME} software, design and name belong to us. What you
          post (such as your profile or an event description) stays yours, and
          you give us the right to show it in the service for the purpose of
          running it.
        </p>
      </LegalSection>

      <LegalSection id="availability" title="Availability and changes">
        <p>
          We try to keep the service running, but it may be unavailable at
          times, and we may change or stop features. The service is provided “as
          is”, without promises that it will always be error-free.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="Limits on our responsibility">
        <p>
          To the extent the law allows, {LEGAL_APP_NAME} is not responsible for
          indirect or consequential losses, for what an organizer or another
          user does, or for losses caused by events outside our control. Nothing
          in these terms limits rights you have by law that cannot be limited.
        </p>
      </LegalSection>

      <LegalSection id="ending" title="Ending your use">
        <p>
          You can stop using {LEGAL_APP_NAME} at any time and ask us to delete
          your account. We may suspend or close an account that breaks these
          terms.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes to these terms">
        <p>
          When we change these terms we update the date at the top. If you keep
          using the service after a change, you accept the new terms.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="Contact">
        <p>
          Questions about these terms? Write to{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
