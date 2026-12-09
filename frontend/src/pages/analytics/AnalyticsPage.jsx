import React from "react";
import { PageHeader, Segmented } from "../../components/ui.jsx";
import { Ds } from "../../lib/core.js";
import { AnalysisToolbar, EmailAnalysis, EventAnalysis, useDateRange, useParamUpdater } from "./ChannelViews.jsx";

/*
  Dashboard → Analytics: email performance only.
  Two views: email funnel and campaigns, and the event registrations that email drove.
*/

const VIEW_OPTIONS = [
  { value: "email", label: "Email" },
  { value: "events", label: "Registrations from email" },
];

function AnalyticsPage() {
  const chart = Ds();
  const [params, update] = useParamUpdater();
  const { range } = useDateRange();
  const raw = params.get("view");
  const view = VIEW_OPTIONS.some((c) => c.value === raw) ? raw : "email";
  const setView = (value) => update({ view: value === "email" ? null : value });

  return (
    <React.Fragment>
      <PageHeader
        title="Analytics"
        sub="Email performance from first send to founders registered. The date range applies to every number on this page."
      />

      <AnalysisToolbar left={<Segmented label="View" value={view} onChange={setView} options={VIEW_OPTIONS} />} />

      {view === "email" && <EmailAnalysis range={range} chart={chart} />}
      {view === "events" && <EventAnalysis range={range} chart={chart} emailFocus />}
    </React.Fragment>
  );
}

export { AnalyticsPage };
export default AnalyticsPage;
