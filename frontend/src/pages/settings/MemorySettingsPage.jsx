/*
  Business memory: what the Brain has learned, with source, confidence and readers.
  Starts empty; entries appear here as they are added.
*/
import React from "react";
import { Brain as BrainIcon } from "lucide-react";
import { Badge, EmptyState, KeyValues, PageHeader, ProvBadge } from "../../components/ui.jsx";
import { Qa } from "../../data/seed.js";

function MemorySettingsPage() {
  return (
    <React.Fragment>
      <PageHeader title="Memory" sub="What the Brain remembers about your outreach, with its source and who can read it." />
      {Qa.length === 0 ? (
        <div className="card">
          <EmptyState icon={BrainIcon} title="No memories yet">Facts the Brain learns from replies, campaigns and decisions will show here.</EmptyState>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 items-start">
          {Qa.map((m) => (
            <div className="card p-5" key={m.id}>
              <div className="flex flex-wrap gap-1.5 items-center"><Badge tone="brand">{m.type}</Badge><ProvBadge prov={m.prov} /></div>
              <p className="text-sm mt-2">{m.text}</p>
              <KeyValues className="mt-3 pt-3 border-t border-line" items={[["Source", m.source], ["Confidence", `${Math.round(m.confidence * 100)}%`], ["Updated", m.updated], ["Readers", m.readers.join(", ")]]} />
            </div>
          ))}
        </div>
      )}
    </React.Fragment>
  );
}

export { MemorySettingsPage };
export default MemorySettingsPage;
