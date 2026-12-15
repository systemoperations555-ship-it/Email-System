import React from "react";
import "./index.css";
import "./styles/system.css";
import "./lib/apiAuth.js";
import { ApprovalCenterPage } from "./pages/dashboard/ApprovalCenterPage.jsx";
import ReactDOM from "react-dom/client";
import { AuthGate } from "./components/AuthGate.jsx";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { Az, Fz, NB, Router, SettingsLayout, _Component117 } from "./app/shell.jsx";
import { AnalyticsPage } from "./pages/analytics/AnalyticsPage.jsx";
import { HomePage } from "./pages/home/HomePage.jsx";
import { CampaignDetailPage } from "./pages/outreach/CampaignDetailPage.jsx";
import { OutreachFollowUpsPage } from "./pages/outreach/OutreachFollowUpsPage.jsx";
import { EventMapPage } from "./pages/outreach/EventMapPage.jsx";
import { OutreachInboxPage } from "./pages/outreach/OutreachInboxPage.jsx";
import { SequencesPage } from "./pages/outreach/SequencesPage.jsx";
import { ReportsPage } from "./pages/reports/ReportsPage.jsx";
import { IntegrationsSettingsPage } from "./pages/settings/IntegrationsSettingsPage.jsx";
import { NotificationSettingsPage } from "./pages/settings/NotificationSettingsPage.jsx";
import { SettingsPage } from "./pages/settings/SettingsPage.jsx";
import { AgentQueuePage } from "./pages/agents/AgentQueuePage.jsx";
import { AgentsPage } from "./pages/agents/AgentsPage.jsx";
import { AgentSetupPage } from "./pages/agents/AgentSetupPage.jsx";
import { BrainPage } from "./pages/brain/BrainPage.jsx";
import { WorkflowsPage } from "./pages/workflows/WorkflowsPage.jsx";
import { WorkflowBuilderPage } from "./pages/workflows/WorkflowBuilderPage.jsx";
import { GraphSettingsPage } from "./pages/settings/GraphSettingsPage.jsx";
import { MemorySettingsPage } from "./pages/settings/MemorySettingsPage.jsx";
import { SkillsSettingsPage } from "./pages/settings/SkillsSettingsPage.jsx";
import { UsageSettingsPage } from "./pages/settings/UsageSettingsPage.jsx";
import { ConnectClaudePage } from "./pages/settings/ConnectClaudePage.jsx";

/* Old agent profile links open the agent in Agent Setup. */
function AgentRedirect() {
  const { id } = useParams();
  return <Navigate to={`/agents/setup?agent=${encodeURIComponent(id)}`} replace={true} />;
}

ReactDOM.createRoot(document.getElementById("root")).render(<React.StrictMode><AuthGate><_Component117><Router><NB><Az><Routes><Route path="/" element={<HomePage />} /><Route path="/analytics" element={<AnalyticsPage />} /><Route path="/dashboard/approvals" element={<ApprovalCenterPage />} /><Route path="/outreach" element={<Navigate to="/" replace={true} />} /><Route path="/outreach/campaigns/:id" element={<CampaignDetailPage />} /><Route path="/outreach/assistant" element={<Navigate to="/" replace={true} />} /><Route path="/outreach/follow-ups" element={<OutreachFollowUpsPage />} /><Route path="/outreach/event-map" element={<EventMapPage />} /><Route path="/outreach/inbox" element={<OutreachInboxPage />} /><Route path="/outreach/sequences" element={<SequencesPage />} /><Route path="/outreach/deliverability" element={<Navigate to="/outreach/sequences?tab=deliverability" replace={true} />} /><Route path="/agents" element={<AgentsPage />} /><Route path="/agents/activity" element={<AgentQueuePage />} /><Route path="/agents/setup" element={<AgentSetupPage />} /><Route path="/agents/approvals" element={<Navigate to="/dashboard/approvals?view=agents" replace={true} />} /><Route path="/agents/:id" element={<AgentRedirect />} /><Route path="/brain" element={<BrainPage />} /><Route path="/workflows" element={<WorkflowsPage />} /><Route path="/workflows/:id" element={<WorkflowBuilderPage />} /><Route path="/reports" element={<ReportsPage />} /><Route path="/settings" element={<SettingsLayout><SettingsPage /></SettingsLayout>} /><Route path="/settings/business" element={<Navigate to="/settings" replace={true} />} /><Route path="/settings/departments" element={<Navigate to="/settings" replace={true} />} /><Route path="/settings/agents" element={<Navigate to="/agents/setup" replace={true} />} /><Route path="/settings/skills" element={<SettingsLayout><SkillsSettingsPage /></SettingsLayout>} /><Route path="/settings/memory" element={<SettingsLayout><MemorySettingsPage /></SettingsLayout>} /><Route path="/settings/graph" element={<SettingsLayout><GraphSettingsPage /></SettingsLayout>} /><Route path="/connect-claude" element={<ConnectClaudePage />} /><Route path="/settings/usage" element={<SettingsLayout><UsageSettingsPage /></SettingsLayout>} /><Route path="/settings/brain" element={<Navigate to="/brain" replace={true} />} /><Route path="/agents/settings" element={<Navigate to="/agents/setup" replace={true} />} /><Route path="/settings/integrations" element={<SettingsLayout><IntegrationsSettingsPage /></SettingsLayout>} /><Route path="/settings/notifications" element={<SettingsLayout><NotificationSettingsPage /></SettingsLayout>} /><Route path="/settings/access" element={<Navigate to="/settings" replace={true} />} /><Route path="/dashboard" element={<Navigate to="/" replace={true} />} /><Route path="/inbox" element={<Navigate to="/outreach/inbox" replace={true} />} /><Route path="/followup" element={<Navigate to="/outreach/follow-ups" replace={true} />} /><Route path="*" element={<Navigate to="/" replace={true} />} /></Routes></Az><Fz /></NB></Router></_Component117></AuthGate></React.StrictMode>);

