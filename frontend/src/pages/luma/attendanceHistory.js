/*
  Previous-event attendance for a guest in Luma Approval.

  Rules (verified attendance only):
  - "Attended" is shown only when a check-in was recorded for that person at that event.
  - A registration with no check-in, at an event where check-ins were recorded, is "Registered, did not attend".
  - A registration at an event with no check-in data is "Attendance not recorded" and never counts as attended.

  Data source: Luma guest lists and check-ins of past F&F events, matched by email.
  Until the Luma guest-list sync is connected, the per-person records below are SAMPLE data,
  attached to real past events. Replace `lookupRecords` with the synced data when available.
*/
import { Zj, an } from "../../lib/core.js";

export const ATTENDANCE_STATUS = {
  confirmed: { label: "Previous attendance confirmed", tone: "good", short: "Attended before" },
  no_show: { label: "Registered before, did not attend", tone: "warn", short: "Registered, no-show" },
  none: { label: "No previous attendance found", tone: "neutral", short: "First time" },
  unavailable: { label: "Attendance history unavailable", tone: "neutral", short: "History unavailable" },
};

const shortName = (name = "") => name.replace(/^Founders & Funders:?\s*/, "");

/** Past events, oldest first. `hasCheckins` = check-ins were recorded, so outcomes can be verified. */
const PAST_EVENTS = an
  .filter((e) => e.bucket === "Completed" && e.registered > 0)
  .map((e) => ({ id: e.id, name: shortName(e.name), date: e.start.slice(0, 10), city: e.city, type: e.type, hasCheckins: (e.checkedIn ?? 0) > 0 }))
  .sort((a, b) => a.date.localeCompare(b.date));

/*
  Sample history pattern per guest, by position in the approval queue, so every state appears.
  Each pattern lists outcomes for consecutive past events: "a" attended (checked in), "n" registered but no check-in.
*/
const PATTERNS = [
  { state: "confirmed", outcomes: ["a", "a", "n"] },
  { state: "none", outcomes: [] },
  { state: "no_show", outcomes: ["n", "n"] },
  { state: "confirmed", outcomes: ["a"] },
  { state: "unavailable", outcomes: ["n"] },
  { state: "none", outcomes: [] },
  { state: "confirmed", outcomes: ["n", "a", "a", "a"] },
];

function lookupRecords(guestId, beforeDate, city) {
  const index = Zj.findIndex((g) => g.id === guestId);
  if (index < 0) return { records: [], sourceAvailable: false };
  const pattern = PATTERNS[index % PATTERNS.length];
  if (!pattern.outcomes.length) return { records: [], sourceAvailable: true };

  const prior = PAST_EVENTS.filter((e) => e.date < beforeDate);
  if (pattern.state === "unavailable") {
    // Registered only at events whose check-ins were never recorded.
    const noData = prior.filter((e) => !e.hasCheckins).slice(-pattern.outcomes.length);
    if (!noData.length) return { records: [], sourceAvailable: false };
    return { records: noData.map((e) => ({ event: e, outcome: "unknown" })), sourceAvailable: true };
  }
  // Prefer the guest's own city, then anywhere; only events with recorded check-ins can verify outcomes.
  const verified = [...prior.filter((e) => e.hasCheckins && e.city === city), ...prior.filter((e) => e.hasCheckins && e.city !== city)];
  const offset = index % 3;
  const picked = verified.slice(offset, offset + pattern.outcomes.length).sort((a, b) => a.date.localeCompare(b.date));
  return {
    records: picked.map((e, i) => ({ event: e, outcome: pattern.outcomes[i] === "a" ? "attended" : "no_show" })),
    sourceAvailable: true,
  };
}

/**
 * Attendance summary for one guest.
 * @returns {{ state, records, attended, registered, verifiedOutcomes, showRate, lastAttended, cities, pattern }}
 */
export function getAttendance(guest, currentEvent) {
  const beforeDate = (currentEvent?.start ?? "9999").slice(0, 10);
  const { records, sourceAvailable } = lookupRecords(guest.id, beforeDate, currentEvent?.city);
  const attended = records.filter((r) => r.outcome === "attended");
  const noShows = records.filter((r) => r.outcome === "no_show");
  const verifiedOutcomes = attended.length + noShows.length;

  let state;
  if (!sourceAvailable) state = "unavailable";
  else if (attended.length) state = "confirmed";
  else if (noShows.length) state = "no_show";
  else if (records.length) state = "unavailable"; // registrations exist but no check-in data to verify them
  else state = "none";

  const showRate = verifiedOutcomes ? attended.length / verifiedOutcomes : null;
  const lastAttended = attended.length ? attended[attended.length - 1].event : null;
  const cities = Array.from(new Set(attended.map((r) => r.event.city)));

  let pattern = null;
  if (state === "confirmed") {
    if (attended.length >= 3) pattern = "Repeat attendee: checked in at most F&F events they registered for.";
    else if (noShows.length) pattern = "Mixed: attended some events, missed others after registering.";
    else pattern = attended.length === 1 ? "Attended once." : "Attends when registered.";
    if (cities.length > 1) pattern += ` Attended in ${cities.join(" and ")}.`;
  } else if (state === "no_show") {
    pattern = `Registered ${noShows.length} time${noShows.length === 1 ? "" : "s"} with no check-in. Consider a reminder or a confirmation before approving.`;
  }

  return { state, records, attended: attended.length, registered: records.length, verifiedOutcomes, showRate, lastAttended, cities, pattern };
}
