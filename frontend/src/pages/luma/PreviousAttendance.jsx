/*
  Previous Event Attendance section for the Luma Approval guest panel.
  Shows only verified attendance (recorded check-ins). A switch hides or shows the section;
  the choice is remembered in this browser.
*/
import React from "react";
import clsx from "clsx";
import { CalendarCheck as CalendarCheckIcon, CalendarX as CalendarXIcon, CircleHelp as CircleHelpIcon, History as HistoryIcon, UserRoundSearch as UserRoundSearchIcon } from "lucide-react";
import { Badge, ProvBadge, Switch } from "../../components/ui.jsx";
import { ATTENDANCE_STATUS, getAttendance } from "./attendanceHistory.js";

const PREF_KEY = "fnf.luma.showAttendance";
const fmtDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const STATE_ICON = { confirmed: CalendarCheckIcon, no_show: CalendarXIcon, none: UserRoundSearchIcon, unavailable: CircleHelpIcon };
const STATE_TILE = { confirmed: "bg-success-soft text-success", no_show: "bg-warning-soft text-warning", none: "bg-muted text-sub", unavailable: "bg-muted text-sub" };
const OUTCOME = {
  attended: { label: "Attended (checked in)", tone: "good" },
  no_show: { label: "Registered, did not attend", tone: "warn" },
  unknown: { label: "Attendance not recorded", tone: "neutral" },
};

const EXPLAIN = {
  confirmed: "Check-ins were recorded for this person at earlier F&F events.",
  no_show: "They registered for earlier events but no check-in was recorded.",
  none: "No registration or check-in for this person in past F&F guest lists.",
  unavailable: "Earlier registrations exist, but check-ins were not recorded for those events, so attendance can't be verified.",
};

export function PreviousAttendance({ guest, event }) {
  const [show, setShow] = React.useState(() => {
    try { return localStorage.getItem(PREF_KEY) !== "0"; } catch { return true; }
  });
  const toggle = (v) => {
    setShow(v);
    try { localStorage.setItem(PREF_KEY, v ? "1" : "0"); } catch { /* ignore */ }
  };
  const data = React.useMemo(() => getAttendance(guest, event), [guest, event]);
  const status = ATTENDANCE_STATUS[data.state];
  const Icon = STATE_ICON[data.state];

  return (
    <section className="mt-6" data-section="attendance">
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[14px] font-semibold text-ink">Previous event attendance</h3>
          {!show && <Badge tone={status.tone}>{status.short}</Badge>}
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-sub cursor-pointer select-none">
          {show ? "Shown" : "Hidden"}
          <Switch on={show} onChange={toggle} label="Show previous event attendance" />
        </label>
      </div>

      {show && (
        <div className="rounded-2xl border border-line overflow-hidden attendance-in">
          <div className="flex items-start gap-3 px-4 py-3.5">
            <span className={clsx("h-9 w-9 rounded-[10px] flex items-center justify-center shrink-0", STATE_TILE[data.state])}><Icon size={18} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[14px] font-semibold text-ink">{status.label}</span>
                <ProvBadge prov="sample" compact />
              </div>
              <p className="text-[12.5px] text-sub mt-0.5">{EXPLAIN[data.state]}</p>
            </div>
          </div>

          {(data.state === "confirmed" || data.state === "no_show") && (
            <dl className="grid grid-cols-3 divide-x divide-line border-t border-line">
              {[
                ["Events attended", data.attended],
                ["Registered before", data.registered],
                ["Show rate", data.showRate == null ? "—" : `${Math.round(data.showRate * 100)}%`],
              ].map(([k, v]) => (
                <div className="px-4 py-2.5" key={k}>
                  <dt className="text-[11.5px] text-sub">{k}</dt>
                  <dd className="num text-[17px] font-semibold text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          )}

          {data.records.length > 0 && (
            <ol className="divide-y divide-line border-t border-line">
              {[...data.records].reverse().map((r) => (
                <li className="flex items-center gap-3 px-4 py-2.5" key={r.event.id}>
                  <span className="w-[84px] shrink-0 text-[12px] text-sub num">{fmtDate(r.event.date)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] text-ink truncate" title={r.event.name}>{r.event.name}</span>
                    <span className="block text-[11.5px] text-sub">{r.event.city}</span>
                  </span>
                  <Badge tone={OUTCOME[r.outcome].tone}>{OUTCOME[r.outcome].label}</Badge>
                </li>
              ))}
            </ol>
          )}

          {data.pattern && (
            <div className="flex gap-2 px-4 py-3 border-t border-line bg-muted/40 text-[12.5px]">
              <HistoryIcon size={14} className="text-sub shrink-0 mt-0.5" />
              <span><b className="font-medium text-ink">Pattern:</b> <span className="text-sub">{data.pattern}{data.lastAttended ? ` Last attended ${fmtDate(data.lastAttended.date)}.` : ""}</span></span>
            </div>
          )}

          <p className="px-4 py-2 border-t border-line text-[11.5px] text-sub">
            Only recorded check-ins count as attendance; a registration alone never does. Source: past Luma guest lists, matched by email.
          </p>
        </div>
      )}
    </section>
  );
}

export default PreviousAttendance;
