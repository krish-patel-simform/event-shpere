import Link from "next/link";
import {
  GOOGLE_PERMISSIONS_URL,
  GOOGLE_USER_DATA_POLICY_URL,
  LEGAL_APP_NAME,
  LEGAL_CONTACT_EMAIL,
  LEGAL_ROUTES,
  PRIVACY_LAST_UPDATED,
} from "../constants";
import { LegalPage, LegalSection } from "./LegalPage";

/**
 * The privacy policy. Every claim here is something the app does today (see the notes next to
 * each section); when the app changes, change the text and `PRIVACY_LAST_UPDATED`.
 */
export function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy policy"
      lastUpdated={PRIVACY_LAST_UPDATED}
      summary={`${LEGAL_APP_NAME} only collects what it needs to run events: your account, your registrations and payments. We never sell your data. If you connect Google Calendar, we only add and change the events we create for you.`}
    >
      <LegalSection id="who" title="Who this policy is for">
        <p>
          This policy explains what {LEGAL_APP_NAME} (“we”, “us”) collects when
          you use the {LEGAL_APP_NAME} website to find events, register, follow
          a schedule, vote in live polls or run events as an organizer. It also
          explains what happens to your data when you choose to connect Google
          Calendar.
        </p>
      </LegalSection>

      <LegalSection id="collect" title="What we collect">
        <ul>
          <li>
            <strong>Account:</strong> your first and last name, your email
            address and your role (attendee, speaker, organizer or admin). Your
            password is never stored: we keep only a one-way hash of it.
          </li>
          <li>
            <strong>Profile (optional):</strong> a phone number, a city and a
            profile photo, if you add them.
          </li>
          <li>
            <strong>Event activity:</strong> the events and sessions you
            register for, your tickets and check-in, the sessions in your agenda
            and the votes you cast in polls.
          </li>
          <li>
            <strong>Payments:</strong> when you buy a ticket you pay on Stripe’s
            page. Your card number never reaches our servers. We keep the
            amount, the status and Stripe’s reference for the payment, so you
            can see your receipts and refunds.
          </li>
          <li>
            <strong>Sign-in data:</strong> small cookies that keep you logged in
            (see “Cookies”), and technical details such as your IP address,
            which we use to limit abuse.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="google" title="Google Calendar (Google user data)">
        <p>
          Connecting Google Calendar is optional. You start it with the “Connect
          Google Calendar” button on your agenda page, and you choose what to
          allow on Google’s own screen.
        </p>
        <p>
          <strong>What we ask Google for:</strong>
        </p>
        <ul>
          <li>
            <strong>Your email address and sign-in identity</strong> (the{" "}
            <code>openid</code> and <code>email</code> scopes), only to show
            “Connected as you@gmail.com” and to know which Google account is
            linked.
          </li>
          <li>
            <strong>
              Permission to create, change and delete calendar events
            </strong>{" "}
            (the <code>calendar.events</code> scope), only so we can put your
            first-choice agenda sessions into your calendar.
          </li>
        </ul>
        <p>
          <strong>What we do with it:</strong> when you press Sync, we create
          one event for each session in your agenda (title, time, place and a
          short description), update it if the session changes, and delete it if
          you remove the session or it is cancelled. We only touch events that{" "}
          {LEGAL_APP_NAME} created. We do not read, list or change any other
          event in your calendar.
        </p>
        <p>
          <strong>What we store:</strong> your Google email address, an
          encrypted token that lets us keep acting for you (AES-256-GCM, the key
          is kept apart from the database), and a list that says which Google
          event belongs to which session. We do not store your calendar
          contents, and we do not keep Google’s short-lived access tokens.
        </p>
        <p>
          <strong>What we never do:</strong> sell or rent this data, use it for
          advertising, use it to train AI or machine-learning models, or let
          people read it, except with your permission, to keep the service
          secure, or when the law requires it.
        </p>
        <p>
          <strong>Stopping it:</strong>
        </p>
        <ul>
          <li>
            Press “Remove events from calendar” to delete every event we
            created, or “Disconnect” to end the connection. Disconnect tells
            Google to cancel our access and deletes the token and the list from
            our database. Events already in your calendar stay unless you
            removed them first.
          </li>
          <li>
            You can also remove our access any time at{" "}
            <a href={GOOGLE_PERMISSIONS_URL} rel="noopener noreferrer">
              your Google account permissions page
            </a>
            .
          </li>
        </ul>
        <p>
          {LEGAL_APP_NAME}’s use and transfer to any other app of information
          received from Google APIs will adhere to the{" "}
          <a href={GOOGLE_USER_DATA_POLICY_URL} rel="noopener noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </LegalSection>

      <LegalSection id="use" title="How we use your information">
        <ul>
          <li>To create your account and keep you signed in.</li>
          <li>
            To register you for events, issue tickets, run check-in and show
            your agenda.
          </li>
          <li>To take payments and refunds and show your payment history.</li>
          <li>
            To send the emails you need: account setup, password reset,
            verification and event notices.
          </li>
          <li>To keep the service secure and to prevent abuse.</li>
        </ul>
      </LegalSection>

      <LegalSection id="share" title="Who we share it with">
        <p>We do not sell your personal information. We share it only with:</p>
        <ul>
          <li>
            <strong>The organizer of an event you register for.</strong> They
            can see your name, your email and your registration and check-in
            status for their event, so they can run it.
          </li>
          <li>
            <strong>Service providers that run the app for us:</strong> Stripe
            (payments), Resend (email), our hosting, database and cache
            providers, and our content management system. They may only use the
            data to provide their service to us.
          </li>
          <li>
            <strong>Authorities,</strong> when the law requires it.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="cookies" title="Cookies and similar storage">
        <ul>
          <li>
            <strong>Login cookies:</strong> two secure, HTTP-only cookies keep
            you signed in. Scripts on the page cannot read them.
          </li>
          <li>
            <strong>Theme choice:</strong> your light or dark preference is kept
            in your browser.
          </li>
          <li>
            <strong>Performance:</strong> we measure page speed in an anonymous
            way, without advertising or tracking across sites.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="security" title="How we protect it">
        <p>
          Connections use HTTPS. Passwords are hashed. Login cookies are
          HTTP-only. Google tokens are encrypted before they are saved. Access
          to each part of the app is checked on the server for every request. No
          system is perfectly secure, but we work to keep your data safe.
        </p>
      </LegalSection>

      <LegalSection id="keep" title="How long we keep it">
        <p>
          We keep your account and event history while your account exists, and
          payment records for as long as accounting rules require. Google
          Calendar data is deleted as soon as you press Disconnect, or when your
          account is deleted.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="Your choices">
        <p>
          You can see and change your name and profile in the app. You can
          disconnect Google Calendar at any time. To ask for a copy of your
          data, a correction or the deletion of your account, write to{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection id="children" title="Children">
        <p>
          {LEGAL_APP_NAME} is not meant for children under 13, and we do not
          knowingly collect their data.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes to this policy">
        <p>
          When we change this policy we update the date at the top. If the
          change is important, we also tell you in the app or by email.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="Contact">
        <p>
          Questions about your privacy? Write to{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
          You can also read our{" "}
          <Link href={LEGAL_ROUTES.terms}>Terms of service</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
