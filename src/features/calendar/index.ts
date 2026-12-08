// Client-safe public API of the calendar feature.
export { GoogleCalendarSection } from "./components/GoogleCalendarSection";
export {
  CALENDAR_CALLBACK_RESULTS,
  calendarStatusSchema,
  connectUrlSchema,
  googleCallbackQuery,
  removeEventsResultSchema,
  syncResultSchema,
  type CalendarCallbackResult,
  type CalendarStatusDto,
  type ConnectUrlDto,
  type GoogleCallbackQuery,
  type RemoveEventsResultDto,
  type SyncResultDto,
} from "./schemas/calendar.schemas";
