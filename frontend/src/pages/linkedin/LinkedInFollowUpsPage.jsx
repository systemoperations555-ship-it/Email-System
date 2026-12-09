import React from "react";
import clsx from "clsx";
import { CalendarClock as CalendarClockIcon, CircleCheck as CircleCheckIcon, History as HistoryIcon } from "lucide-react";
import { Lh } from "../../components/shared.jsx";
import { Badge, Drawer, EmptyState, Field, FilterBar, KeyValues, PageHeader, Panel, Segmented, StatStrip } from "../../components/ui.jsx";
import { Bb, Fu, Xj, dn, fh, kn, pt, yi, zt } from "../../lib/core.js";

const SMALL_BTN = "btn h-8 !py-0 !px-2.5 !text-[13px]";
const CLOSED = ["replied", "interested", "registered", "not_interested"];
const DUE_ORDER = { overdue: 0, today: 1, scheduled: 2, none: 3 };

const initials = (name = "") => name.split(/\s+/).map((w) => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase();

function Avatar({ name }) {
  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[12px] font-semibold text-accent" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

function DueBadge({ person }) {
  const due = yi(person);
  return (
    <Badge tone={due === "overdue" ? "bad" : due === "today" ? "warn" : "good"}>
      {due === "overdue" ? "Overdue" : due === "today" ? "Today" : zt(person.nextAt)}
    </Badge>
  );
}

function LinkedInFollowUpsPage() {
  const { items } = Xj();
  const me = kn();
  const [due, setDue] = React.useState("all");
  const [openId, setOpenId] = React.useState(null);

  const open = items.filter((p) => p.nextAt && !CLOSED.includes(p.stage));
  const shown = open
    .filter((p) => due === "all" || yi(p) === due)
    .sort((a, b) => DUE_ORDER[yi(a)] - DUE_ORDER[yi(b)] || String(a.nextAt).localeCompare(String(b.nextAt)));
  const countDue = (k) => open.filter((p) => yi(p) === k).length;

  const current = items.find((p) => p.id === openId) ?? null;
  const last = React.useRef(current);
  if (current) last.current = current;
  const person = current ?? last.current;

  const followUp = async (p, days) => {
    const at = new Date().toISOString();
    await pt("liPipeline", p.id, {
      stage: p.stage === "connected" ? "messaged" : p.stage,
      nextAt: days ? new Date(Date.now() + days * 86400000).toISOString() : null,
      lastAt: at,
      history: [...p.history, { at, by: me, text: days ? `Followed up; next in ${days} days` : "Followed up; no further follow-up scheduled" }],
    });
  };

  return (
    <React.Fragment>
      <PageHeader title="Follow-Ups" sub="Who to follow up with on LinkedIn, and when. People who replied drop off this list so nobody gets a second nudge." />
      <StatStrip
        prov="sample"
        items={[
          { label: "Overdue", value: countDue("overdue"), tone: "bad", onClick: () => setDue("overdue"), active: due === "overdue" },
          { label: "Due today", value: countDue("today"), tone: "warn", onClick: () => setDue("today"), active: due === "today" },
          { label: "Scheduled", value: countDue("scheduled"), onClick: () => setDue("scheduled"), active: due === "scheduled" },
          { label: "All follow-ups", value: open.length, onClick: () => setDue("all"), active: due === "all" },
        ]}
      />
      <FilterBar onClear={() => setDue("all")} active={due !== "all"}>
        <Field label="Due">
          <Segmented
            label="Due"
            value={due}
            onChange={setDue}
            options={[
              { value: "all", label: "All", count: open.length },
              { value: "overdue", label: "Overdue", count: countDue("overdue") },
              { value: "today", label: "Today", count: countDue("today") },
              { value: "scheduled", label: "Scheduled", count: countDue("scheduled") },
            ]}
          />
        </Field>
      </FilterBar>

      <Panel flush title="Follow-up queue" sub="Most urgent first">
        {shown.length ? (
          <ul className="divide-y divide-line border-t border-line/60" id="li-followups">
            {shown.map((p) => {
              const lastStep = p.history?.slice(-1)[0];
              return (
                <li key={p.id} className={clsx("px-5 py-4 transition-colors", openId === p.id ? "bg-accent/5" : "hover:bg-accent/[0.03]")}>
                  <div className="flex items-start gap-3">
                    <Avatar name={p.name} />
                    <button type="button" onClick={() => setOpenId(p.id)} className="min-w-0 flex-1 text-left">
                      <div className="truncate text-[14px] font-semibold text-ink" title={p.name}>{p.name}</div>
                      <div className="truncate text-xs text-sub" title={`${p.title} · ${p.company}`}>{p.title} · {p.company}</div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge>{Bb[p.stage]}</Badge>
                      <DueBadge person={p} />
                    </div>
                  </div>
                  {lastStep && (
                    <div className="mt-3 pl-12">
                      <button type="button" onClick={() => setOpenId(p.id)} className="flex w-full items-start gap-2 rounded-xl bg-muted/70 px-3.5 py-2.5 text-left text-[13px] text-ink">
                        <HistoryIcon size={13} className="mt-0.5 shrink-0 text-sub" />
                        <span className="min-w-0 flex-1 line-clamp-2">{lastStep.text}</span>
                        <span className="shrink-0 text-[11px] text-sub">{dn(lastStep.at)}</span>
                      </button>
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 pl-12">
                    <div className="min-w-0 flex-1 truncate text-xs text-sub">
                      {fh[p.account]?.name ?? p.account} · {Fu(p.eventId)}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button className={SMALL_BTN} onClick={() => followUp(p, null)}>Done</button>
                      <button className={SMALL_BTN} onClick={() => followUp(p, 3)}><CircleCheckIcon size={13} />Done, +3 d</button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={CalendarClockIcon} title="No follow-ups due" />
        )}
      </Panel>

      <Drawer
        open={!!current}
        onClose={() => setOpenId(null)}
        title={person?.name}
        sub={person ? `${person.title} · ${person.company}` : undefined}
        footer={(close) =>
          person && (
            <React.Fragment>
              <button className="btn" onClick={async () => { await followUp(person, null); close(); }}>Done, no more follow-ups</button>
              <button className="btn-primary" onClick={async () => { await followUp(person, 3); close(); }}><CircleCheckIcon size={14} />Done, follow up in 3 days</button>
            </React.Fragment>
          )
        }
      >
        {person && (
          <div className="space-y-6">
            <KeyValues
              items={[
                ["Stage", Bb[person.stage]],
                ["Due", <DueBadge person={person} key="d" />],
                ["Account", fh[person.account]?.name ?? person.account],
                ["Event", Fu(person.eventId)],
                ["Last activity", zt(person.lastAt)],
              ]}
            />
            <section>
              <h3 className="mb-3 text-[13px] font-semibold text-ink">History</h3>
              {person.history?.length ? (
                <ol className="space-y-2">
                  {[...person.history].reverse().map((h, i) => (
                    <li key={i} className="rounded-xl bg-muted/70 px-3.5 py-2.5 text-[13px]">
                      <div className="text-ink">{h.text}</div>
                      <div className="mt-0.5 text-[11px] text-sub">{h.by ? `${h.by} · ` : ""}{dn(h.at)}</div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-sub">No activity yet.</p>
              )}
            </section>
          </div>
        )}
      </Drawer>
      <Lh what="Follow-ups" />
    </React.Fragment>
  );
}

export { LinkedInFollowUpsPage };
export default LinkedInFollowUpsPage;
