import {
  Bell,
  BellRing,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Clock,
  CreditCard,
  Landmark,
  LayoutDashboard,
  ListChecks,
  MailWarning,
  MapPin,
  Mic,
  Percent,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  Ticket,
  TrendingUp,
  User,
  UserCog,
  Users,
  Vote,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { PermissionCode } from "@/src/core/auth/permission-catalog";
import { AGENDA_ROUTES } from "@/src/features/agenda";
import { EARNINGS_ROUTES } from "@/src/features/earnings";
import { EMAIL_ROUTES } from "@/src/features/email";
import { EVENT_ROUTES } from "@/src/features/events";
import { NOTIFICATION_ROUTES } from "@/src/features/notifications";
import { ORGANIZER_ROUTES } from "@/src/features/organizer";
import { PAYMENT_HISTORY_ROUTES } from "@/src/features/payment-history";
import { PAYMENT_ROUTES } from "@/src/features/payments";
import { POLL_ROUTES } from "@/src/features/polls";
import { REVENUE_ROUTES } from "@/src/features/platform-revenue";
import { PROFILE_ROUTES } from "@/src/features/profile";
import { REGISTRATION_ROUTES } from "@/src/features/registrations";
import { SESSION_ROUTES } from "@/src/features/sessions";
import { SPEAKER_PROFILE_ROUTE } from "@/src/features/speakers";
import { USER_ROUTES } from "@/src/features/users";
import { VENUE_ROUTES } from "@/src/features/venues";

/**
 * Who sees a menu link: "public" (guests too), "signed-in" (any account) or one permission code.
 * Required, so every new link has to say who it is for. Hiding a link is not protection: the
 * page has its own PermissionGate and the API checks again.
 */
export type NavAccess = "public" | "signed-in" | PermissionCode;

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  access: NavAccess;
};
export type NavSection = { heading?: string; items: readonly NavItem[] };

/**
 * Admin pages the dashboard links to. Each path belongs to its feature (ORGANIZER_ROUTES,
 * USER_ROUTES), so a page is renamed in one place; this only gathers them for the menu and the
 * admin overview.
 */
export const ADMIN_ROUTES = {
  organizers: ORGANIZER_ROUTES.list,
  events: EVENT_ROUTES.manage,
  sessions: SESSION_ROUTES.manage,
  polls: POLL_ROUTES.admin,
  users: USER_ROUTES.list,
  venues: VENUE_ROUTES.list,
  emailFailures: EMAIL_ROUTES.failures,
  notificationFailures: NOTIFICATION_ROUTES.failures,
  platformFee: PAYMENT_ROUTES.platformFee,
  payoutAccounts: PAYMENT_ROUTES.payoutAccounts,
} as const;

/**
 * The app's side menu. Pages other than the dashboard are built in later weeks; their links
 * already point at the final paths.
 */
export const NAV_SECTIONS: readonly NavSection[] = [
  {
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        access: "signed-in",
      },
    ],
  },
  {
    heading: "Discover",
    items: [
      {
        label: "Browse events",
        href: "/events",
        icon: CalendarDays,
        access: "public",
      },
      { label: "Speakers", href: "/speakers", icon: User, access: "public" },
      {
        label: "Browse venues",
        href: VENUE_ROUTES.browse,
        icon: MapPin,
        access: "public",
      },
    ],
  },
  {
    heading: "My activity",
    items: [
      {
        label: "My tickets",
        href: REGISTRATION_ROUTES.myTickets,
        icon: Ticket,
        access: "REGISTRATION_VIEW_OWN",
      },
      {
        label: "My agenda",
        href: AGENDA_ROUTES.mine,
        icon: Clock,
        access: "SCHEDULE_MANAGE",
      },
      {
        // The cards an attendee keeps for checkout (user and speaker, who can pay).
        label: "Saved cards",
        href: PAYMENT_ROUTES.savedCards,
        icon: CreditCard,
        access: "PAYMENT_CHECKOUT",
      },
      {
        // The buyer's payments and refunds with receipts (user and speaker, who can pay).
        label: "Payment history",
        href: PAYMENT_HISTORY_ROUTES.list,
        icon: Receipt,
        access: "PAYMENT_VIEW_OWN",
      },
    ],
  },
  {
    // Polls of the events the person registered for (every account can vote).
    heading: "Live",
    items: [
      {
        label: "Live polls",
        href: POLL_ROUTES.attendee,
        icon: Vote,
        access: "POLL_VOTE",
      },
    ],
  },
  {
    // Organizer workspace. "My tickets" above is the attendee's registrations; this one lists the
    // events the organizer runs, so it needs a permission only organizers (and admins) have.
    heading: "Manage events",
    items: [
      {
        label: "My Events",
        href: EVENT_ROUTES.list,
        icon: CalendarCheck,
        access: "EVENT_MANAGE_OWN",
      },
      {
        // The polls of the sessions of the organizer's own events.
        label: "Polls",
        href: POLL_ROUTES.organizer,
        icon: Vote,
        access: "POLL_MANAGE_EVENT",
      },
    ],
  },
  {
    // Speaker workspace: each link needs a permission only the speaker role has.
    heading: "Speaking",
    items: [
      {
        label: "My sessions",
        href: SESSION_ROUTES.list,
        icon: Mic,
        access: "SPEAKER_MANAGE_OWN",
      },
      {
        // The speaker's calendar: their sessions by day, optionally with the whole programme.
        label: "My schedule",
        href: SESSION_ROUTES.schedule,
        icon: CalendarClock,
        access: "SPEAKER_MANAGE_OWN",
      },
      {
        // The polls of the sessions the speaker presents (events → sessions → their polls).
        label: "Polls",
        href: POLL_ROUTES.speaker,
        icon: Vote,
        access: "POLL_MANAGE_ASSIGNED",
      },
      {
        label: "Edit my profile",
        href: SPEAKER_PROFILE_ROUTE,
        icon: UserCog,
        access: "SPEAKER_MANAGE_OWN",
      },
    ],
  },
  {
    heading: "Manage",
    items: [
      {
        label: "Organizers",
        href: ADMIN_ROUTES.organizers,
        icon: ShieldCheck,
        access: "ORGANIZER_VERIFY",
      },
      {
        // Every organizer's events. Organizers have "My Events" (EVENT_MANAGE_OWN) instead.
        label: "Manage events",
        href: ADMIN_ROUTES.events,
        icon: CalendarCheck,
        access: "EVENT_MANAGE_ALL",
      },
      {
        label: "Manage sessions",
        href: ADMIN_ROUTES.sessions,
        icon: ListChecks,
        access: "EVENT_MANAGE_ALL",
      },
      {
        // The polls of every event on the platform.
        label: "Polls",
        href: ADMIN_ROUTES.polls,
        icon: Vote,
        access: "POLL_MANAGE_ALL",
      },
      {
        label: "Users",
        href: ADMIN_ROUTES.users,
        icon: Users,
        access: "USER_VIEW",
      },
      {
        label: "Venues",
        href: ADMIN_ROUTES.venues,
        icon: Building2,
        access: "VENUE_MANAGE",
      },
      {
        // Emails that failed every attempt (the dead letter queue): retry or discard.
        label: "Email failures",
        href: ADMIN_ROUTES.emailFailures,
        icon: MailWarning,
        access: "EMAIL_FAILURE_MANAGE",
      },
      {
        // In-app and push notifications that failed every attempt: retry or discard.
        label: "Notification failures",
        href: ADMIN_ROUTES.notificationFailures,
        icon: BellRing,
        access: "NOTIFICATION_FAILURE_MANAGE",
      },
    ],
  },
  {
    // Admin money pages. "Payout accounts" is read-only, so it needs only PAYMENT_VIEW_ALL.
    heading: "Payments",
    items: [
      {
        // Fee income, Stripe costs and payouts to the platform bank.
        label: "Platform revenue",
        href: REVENUE_ROUTES.overview,
        icon: TrendingUp,
        access: "PAYMENT_VIEW_ALL",
      },
      {
        label: "Platform fee",
        href: ADMIN_ROUTES.platformFee,
        icon: Percent,
        access: "PLATFORM_FEE_MANAGE",
      },
      {
        label: "Payout accounts",
        href: ADMIN_ROUTES.payoutAccounts,
        icon: Landmark,
        access: "PAYMENT_VIEW_ALL",
      },
    ],
  },
  {
    heading: "Account",
    items: [
      {
        // The organizer's money: balance, sales, payouts to their bank.
        label: "Earnings",
        href: EARNINGS_ROUTES.overview,
        icon: Wallet,
        access: "PAYMENT_VIEW_EVENT",
      },
      {
        // Where the organizer connects their own Stripe account to get paid.
        label: "Payout account",
        href: PAYMENT_ROUTES.organizerPayout,
        icon: Landmark,
        access: "PAYOUT_ACCOUNT_MANAGE_OWN",
      },
      {
        label: "Notifications",
        href: NOTIFICATION_ROUTES.list,
        icon: Bell,
        access: "NOTIFICATION_VIEW",
      },
      {
        label: "Profile & settings",
        href: PROFILE_ROUTES.settings,
        icon: SlidersHorizontal,
        access: "PROFILE_VIEW",
      },
    ],
  },
];
