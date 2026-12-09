/*
  In-page tab switch for sections that host a merged sub-page (Sequences + Deliverability,
  Luma overview + Event analysis, Monitoring + Pixel health). The active tab lives in the URL
  as ?tab=<id>; the default tab drops the param so the section's plain URL stays canonical.
*/
import React from "react";
import { useSearchParams } from "react-router-dom";
import { Tabs } from "../components/ui.jsx";

/** Reads and writes ?tab=. Unknown values fall back to the default tab. */
export function useTabParam(ids, fallback) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab = ids.includes(raw) ? raw : fallback;
  const setTab = React.useCallback((id) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id === fallback) next.delete("tab");
      else next.set("tab", id);
      return next;
    }, { replace: true });
  }, [setParams, fallback]);
  return [tab, setTab];
}

/** The tab row at the top of the page content, with the active tab's actions on the right. */
export function SectionTabs({ tabs, value, onChange, actions }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-3">
      <div className="min-w-0 max-w-full">
        <Tabs tabs={tabs} value={value} onChange={onChange} />
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  );
}
