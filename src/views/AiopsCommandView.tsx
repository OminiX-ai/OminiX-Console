import React, { useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ClipboardList,
  Play,
  Send,
  ShieldCheck,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import {
  StatusBadge,
  severityTone,
  tierShortLabel,
  tierTone,
} from '../components/StatusBadge';
import type {
  OpsAgentResponse,
  OpsToolCallResult,
  OpsToolDescriptor,
} from '../types/ominix';
import { formatClockTime, formatRelativeTime } from '../utils/format';

const OPS_PHASES = ['detect', 'diagnose', 'plan', 'act', 'propose', 'verify', 'postmortem'];

interface ChatTurn {
  id: string;
  prompt: string;
  dryRun: boolean;
  escalated: boolean;
  response: OpsAgentResponse;
  ts_ms: number;
}

const QUICK_PROMPTS = [
  'Load OminiX-OCR-v2 onto ms002 with dry-run preview',
  'Inspect ms004 wired memory and trigger idle rebalance',
  'Propose draining ms004 for maintenance (Tier 2)',
  'Summarize current fleet topology and KDN hit rate',
];

export const AiopsCommandView: React.FC = () => {
  const {
    manifest,
    incidents,
    approvals,
    audit,
    tools,
    lastCycleReport,
    resolveIncident,
    decideApproval,
    executeTool,
    runOpsCycle,
    chatOps,
  } = useConsole();

  const [cycleRunning, setCycleRunning] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatDryRun, setChatDryRun] = useState(true);
  const [chatEscalate, setChatEscalate] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);

  const [tierFilter, setTierFilter] = useState<string>('all');
  const [selectedTool, setSelectedTool] = useState<OpsToolDescriptor | null>(
    () => tools[0] ?? null,
  );
  const [toolArgsJson, setToolArgsJson] = useState<string>('{}');
  const [toolResult, setToolResult] = useState<OpsToolCallResult | null>(null);
  const [toolError, setToolError] = useState<string | null>(null);
  const [toolBusy, setToolBusy] = useState(false);

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'pending'),
    [approvals],
  );

  const filteredTools = useMemo(() => {
    if (tierFilter === 'all') return tools;
    return tools.filter((t) => t.tier === tierFilter);
  }, [tools, tierFilter]);

  const activeTool = selectedTool ?? filteredTools[0] ?? null;

  const handleRunCycle = async () => {
    setCycleRunning(true);
    try {
      await runOpsCycle();
    } finally {
      setCycleRunning(false);
    }
  };

  const handleSendChat = async (e?: React.FormEvent, overridePrompt?: string) => {
    e?.preventDefault();
    const prompt = (overridePrompt ?? chatInput).trim();
    if (!prompt || chatBusy) return;
    setChatBusy(true);
    try {
      const response = await chatOps({
        prompt,
        dry_run: chatDryRun,
        execute_plan: !chatDryRun,
        escalate: chatEscalate,
      });
      setChatHistory((prev) => [
        {
          id: `chat_${Date.now()}`,
          prompt,
          dryRun: chatDryRun,
          escalated: chatEscalate,
          response,
          ts_ms: Date.now(),
        },
        ...prev,
      ]);
      if (!overridePrompt) setChatInput('');
    } finally {
      setChatBusy(false);
    }
  };

  const handleSelectTool = (tool: OpsToolDescriptor) => {
    setSelectedTool(tool);
    setToolResult(null);
    setToolError(null);
    if (tool.name === 'node.inspect_hardware' || tool.name === 'node.cordon' || tool.name === 'node.uncordon') {
      setToolArgsJson(JSON.stringify({ node_id: 'ms004' }, null, 2));
    } else if (tool.name === 'node.drain_and_leave') {
      setToolArgsJson(JSON.stringify({ node_id: 'ms004', force: false }, null, 2));
    } else if (tool.name === 'model.load_on_node') {
      setToolArgsJson(JSON.stringify({ model_id: 'OminiX-OCR-v2', node_id: 'ms002' }, null, 2));
    } else if (tool.name === 'cluster.switch_mode') {
      setToolArgsJson(JSON.stringify({ mode: 'mode_b' }, null, 2));
    } else {
      setToolArgsJson('{}');
    }
  };

  const handleInvokeTool = async (dryRun: boolean) => {
    if (!activeTool) return;
    setToolError(null);
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(toolArgsJson || '{}') as Record<string, unknown>;
    } catch {
      setToolError('Arguments must be valid JSON object.');
      return;
    }
    setToolBusy(true);
    try {
      const res = await executeTool({
        tool: activeTool.name,
        args: parsedArgs,
        dry_run: dryRun,
        actor: 'ominix-console',
      });
      setToolResult(res);
    } catch (err) {
      setToolError(err instanceof Error ? err.message : String(err));
    } finally {
      setToolBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* OpsLoop Control Header */}
      <div className="panel">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">
              <Bot size={16} /> octos Autonomous OpsLoop Command Center
            </h2>
            <p className="muted-text">
              Runtime: <span className="mono">{manifest.ops_loop.runtime}</span> (
              <span className="mono">{manifest.ops_loop.octos_api_type}</span>) · Primary:{' '}
              <span className="mono">{manifest.ops_loop.primary_model}</span> → Escalation:{' '}
              <span className="mono">{manifest.ops_loop.escalation_model}</span>
            </p>
          </div>
          <div className="row-actions">
            <StatusBadge
              label={manifest.ops_loop.auto_heal_tier1 ? 'Tier 1 Auto-Heal ON' : 'Tier 1 Manual'}
              tone={manifest.ops_loop.auto_heal_tier1 ? 'emerald' : 'amber'}
              pulse={manifest.ops_loop.auto_heal_tier1}
              mono
            />
            <StatusBadge
              label={`${pendingApprovals.length} Tier 2 Pending`}
              tone={pendingApprovals.length > 0 ? 'rose' : 'emerald'}
              mono
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={cycleRunning}
              onClick={() => void handleRunCycle()}
            >
              <Play size={13} /> {cycleRunning ? 'Running Ops Cycle...' : 'Run Ops Cycle'}
            </button>
          </div>
        </div>

        {lastCycleReport && (
          <div
            style={{
              marginTop: 12,
              padding: 11,
              borderRadius: 8,
              background: 'var(--bg-well)',
              border: '1px solid rgba(34, 211, 238, 0.35)',
            }}
          >
            <div className="panel-header" style={{ marginBottom: 6 }}>
              <span className="mono" style={{ fontSize: 12, color: '#67e8f9', fontWeight: 650 }}>
                Latest OpsLoop Cycle · epoch #{lastCycleReport.cluster_epoch} ·{' '}
                {lastCycleReport.anomalies_detected} anomaly(s) detected
              </span>
              <span className="muted-text mono">{formatClockTime(lastCycleReport.ts_ms)}</span>
            </div>
            {lastCycleReport.diagnoses.length === 0 ? (
              <p className="muted-text">All nodes, pods, KDN links, and replicas passed health guardrails.</p>
            ) : (
              lastCycleReport.diagnoses.map((d) => (
                <div key={d.incident_id} style={{ fontSize: 12.5 }}>
                  <div>
                    <strong className="mono">{d.incident_id}</strong> ({d.target}) via{' '}
                    <span className="mono">{d.runtime}</span> / <span className="mono">{d.model_used}</span>
                  </div>
                  <div style={{ marginTop: 3 }}>{d.root_cause}</div>
                  <div className="muted-text mono" style={{ marginTop: 4 }}>
                    {d.postmortem}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Tier 2 Human-Approval Queue + Natural-Language Ops Chatbox */}
      <div className="grid-2">
        {/* Tier 2 Human Approval Queue */}
        <section className="panel" aria-label="Tier 2 Human-Approval Queue">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <ShieldCheck size={15} /> Tier 2 Human-Approval Queue
              </h3>
              <p className="muted-text">
                High-risk mutations (<span className="mono">/v1/ops/approvals</span>) require explicit operator sign-off
              </p>
            </div>
            <StatusBadge
              label={`${pendingApprovals.length} pending`}
              tone={pendingApprovals.length > 0 ? 'rose' : 'slate'}
              mono
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {approvals.length === 0 ? (
              <p className="muted-text">No approval tickets recorded.</p>
            ) : (
              approvals.map((apr) => (
                <div
                  key={apr.approval_id}
                  className={`approval-card ${apr.status === 'pending' ? 'pending' : ''}`}
                >
                  <div className="panel-header" style={{ marginBottom: 0 }}>
                    <div>
                      <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                        {apr.tool}
                      </span>{' '}
                      <span className="muted-text mono">({apr.approval_id})</span>
                    </div>
                    <StatusBadge
                      label={apr.status.toUpperCase()}
                      tone={
                        apr.status === 'pending'
                          ? 'rose'
                          : apr.status === 'executed' || apr.status === 'approved'
                            ? 'emerald'
                            : 'slate'
                      }
                      mono
                    />
                  </div>
                  <div style={{ fontSize: 12.5 }}>{apr.impact_summary}</div>
                  <div className="muted-text" style={{ fontSize: 11.5 }}>
                    <strong>Rollback plan:</strong> {apr.rollback_plan}
                  </div>
                  <pre className="code-block">{JSON.stringify(apr.args)}</pre>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span className="muted-text mono" style={{ fontSize: 11 }}>
                      by {apr.requested_by} · {formatRelativeTime(apr.created_at_ms)}
                    </span>
                    {apr.status === 'pending' ? (
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          onClick={() => void decideApproval(apr.approval_id, true)}
                        >
                          <CheckCircle2 size={13} /> Approve
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void decideApproval(apr.approval_id, false)}
                        >
                          <XCircle size={13} /> Reject
                        </button>
                      </div>
                    ) : (
                      <span className="muted-text mono" style={{ fontSize: 11 }}>
                        decided by {apr.decided_by ?? 'operator'}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Natural-Language Ops Chatbox */}
        <section className="panel" aria-label="Natural-Language Ops Chat">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <Terminal size={15} /> Natural-Language Ops Orchestrator
              </h3>
              <p className="muted-text">
                Translates operator commands via <span className="mono">POST /v1/ops/chat</span> with dry-run plan preview
              </p>
            </div>
          </div>

          <div className="chip-row" style={{ marginBottom: 10 }}>
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                className="chip"
                onClick={() => void handleSendChat(undefined, qp)}
              >
                {qp}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => void handleSendChat(e)}
            style={{ display: 'flex', flexDirection: 'column', gap: 9 }}
          >
            <textarea
              className="textarea"
              rows={2}
              placeholder="e.g. Load Mistral 5 onto 910B2, inspect ms004 wired memory, or check KDN hit ratio..."
              aria-label="Ops Chat Prompt"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div className="row-actions" style={{ gap: 12 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={chatDryRun}
                    onChange={(e) => setChatDryRun(e.target.checked)}
                  />
                  Dry-Run Plan Preview
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={chatEscalate}
                    onChange={(e) => setChatEscalate(e.target.checked)}
                  />
                  Escalate to DeepSeek
                </label>
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={chatBusy}>
                <Send size={13} /> {chatBusy ? 'Planning...' : 'Send Ops Command'}
              </button>
            </div>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
            {chatHistory.length === 0 ? (
              <p className="muted-text">
                Submit an instruction above to generate a guardrailed dry-run plan using local Qwen4 / DeepSeek.
              </p>
            ) : (
              chatHistory.map((turn) => (
                <div key={turn.id} className="incident-card">
                  <div className="panel-header" style={{ marginBottom: 0 }}>
                    <span style={{ fontWeight: 600, fontSize: 12.5 }}>{turn.prompt}</span>
                    <StatusBadge
                      label={`${turn.response.model_used} · ${turn.dryRun ? 'DRY-RUN' : 'EXEC'}`}
                      tone={turn.dryRun ? 'cyan' : 'emerald'}
                      mono
                    />
                  </div>
                  <div style={{ fontSize: 12.5 }}>{turn.response.reply}</div>
                  {turn.response.planned_actions.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div className="kpi-label">Planned Actions ({turn.response.planned_actions.length})</div>
                      {turn.response.planned_actions.map((act, idx) => (
                        <div
                          key={`${act.tool}-${idx}`}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 5,
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            fontSize: 11.5,
                          }}
                        >
                          <strong className="mono">{act.tool}</strong>{' '}
                          <span className="muted-text">— {act.reason}</span>
                          <div className="mono muted-text" style={{ fontSize: 10.5 }}>
                            args: {JSON.stringify(act.args)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Live Incident Timeline */}
      <section className="panel" aria-label="Live Incident Timeline">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              Live Incident Timeline (<span className="mono">/v1/ops/incidents</span>)
            </h3>
            <p className="muted-text">
              Autonomous 6-stage lifecycle: Detect → Diagnose → Plan → Act/Propose → Verify → Postmortem
            </p>
          </div>
          <span className="muted-text mono">{incidents.length} incident(s)</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {incidents.length === 0 ? (
            <p className="muted-text">No live or historical incidents recorded.</p>
          ) : (
            incidents.map((inc) => {
            const seenPhases = new Set(inc.timeline.map((t) => t.phase.toLowerCase()));
            return (
              <div key={inc.incident_id} className="incident-card">
                <div className="panel-header" style={{ marginBottom: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong className="mono">{inc.incident_id}</strong>
                    <StatusBadge
                      label={inc.severity.toUpperCase()}
                      tone={severityTone(inc.severity)}
                      mono
                    />
                    <StatusBadge
                      label={inc.status.toUpperCase()}
                      tone={inc.status === 'resolved' ? 'emerald' : inc.status === 'mitigating' ? 'amber' : 'rose'}
                      mono
                    />
                    <span className="mono muted-text">target: {inc.target}</span>
                    {inc.model_used && (
                      <StatusBadge label={inc.model_used} tone="violet" mono />
                    )}
                  </div>
                  {inc.status !== 'resolved' && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      onClick={() => void resolveIncident(inc.incident_id)}
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>

                <div style={{ fontSize: 13, fontWeight: 550 }}>{inc.summary}</div>
                {inc.diagnosis && (
                  <div className="muted-text" style={{ fontSize: 12 }}>
                    <strong>Diagnosis:</strong> {inc.diagnosis}
                  </div>
                )}

                <div className="phase-rail" aria-label="Incident lifecycle phases">
                  {OPS_PHASES.map((phase) => (
                    <span
                      key={phase}
                      className={`phase-step ${seenPhases.has(phase) ? 'hit' : ''}`}
                    >
                      {phase}
                    </span>
                  ))}
                </div>

                <ul className="timeline-list">
                  {inc.timeline.map((entry, idx) => (
                    <li key={`${inc.incident_id}-t-${idx}`} className="timeline-item">
                      <span className="mono muted-text">{formatClockTime(entry.ts_ms)}</span>
                      <span className="mono" style={{ color: '#67e8f9', fontWeight: 600 }}>
                        {entry.phase}
                      </span>
                      <span>{entry.summary}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          }))}
        </div>
      </section>

      {/* Typed Tier 0/1/2 Tool Catalog Browser + Audit Log Viewer */}
      <div className="grid-2">
        <section className="panel" aria-label="Typed Ops Tool Catalog">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <Wrench size={15} /> Typed Ops Tool Catalog (<span className="mono">/v1/ops/tools</span>)
              </h3>
              <p className="muted-text">
                Inspect Tier 0/1/2 guardrails and run dry-run previews or direct executions
              </p>
            </div>
            <div className="chip-row">
              {['all', 'tier0_read_only', 'tier1_self_heal', 'tier2_approval_required'].map(
                (t) => (
                  <button
                    key={t}
                    type="button"
                    className={`chip mono ${tierFilter === t ? 'active' : ''}`}
                    onClick={() => setTierFilter(t)}
                  >
                    {t === 'all' ? 'All' : t.split('_')[0]}
                  </button>
                ),
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr)',
              gap: 6,
              maxHeight: 220,
              overflowY: 'auto',
              marginBottom: 12,
            }}
          >
            {filteredTools.length === 0 ? (
              <p className="muted-text">No Ops tools loaded.</p>
            ) : (
              filteredTools.map((tool) => (
              <button
                key={tool.name}
                type="button"
                className={`nav-item ${activeTool?.name === tool.name ? 'active' : ''}`}
                style={{
                  border: '1px solid var(--border-subtle)',
                  background:
                    activeTool?.name === tool.name ? 'rgba(34,211,238,0.1)' : 'var(--bg-well)',
                }}
                onClick={() => handleSelectTool(tool)}
              >
                <span className="mono" style={{ fontSize: 12 }}>
                  {tool.name}
                </span>
                <StatusBadge label={tierShortLabel(tool.tier)} tone={tierTone(tool.tier)} mono />
              </button>
            )))}
          </div>

          {activeTool && (
            <div
              style={{
                padding: 11,
                borderRadius: 8,
                background: 'var(--bg-well)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="mono">{activeTool.name}</strong>
                <StatusBadge
                  label={tierShortLabel(activeTool.tier)}
                  tone={tierTone(activeTool.tier)}
                  mono
                />
              </div>
              <p className="muted-text">{activeTool.description}</p>
              <label className="field-label">
                Arguments (JSON)
                <textarea
                  className="textarea mono"
                  rows={3}
                  value={toolArgsJson}
                  onChange={(e) => setToolArgsJson(e.target.value)}
                />
              </label>
              {toolError && <div style={{ color: '#fda4af', fontSize: 12 }}>{toolError}</div>}
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={toolBusy}
                  onClick={() => void handleInvokeTool(true)}
                >
                  Dry-Run Preview
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={toolBusy}
                  onClick={() => void handleInvokeTool(false)}
                >
                  Execute Tool
                </button>
              </div>
              {toolResult && (
                <pre className="code-block">{JSON.stringify(toolResult, null, 2)}</pre>
              )}
            </div>
          )}
        </section>

        {/* Audit Log Viewer */}
        <section className="panel" aria-label="AIOps Audit Log">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <ClipboardList size={15} /> Audit Log Viewer (<span className="mono">/v1/ops/audit</span>)
              </h3>
              <p className="muted-text">Immutable log of every Tier 0/1/2 tool call, dry-run, and approval</p>
            </div>
            <span className="muted-text mono">{audit.length} entries</span>
          </div>

          <div className="table-wrap" style={{ maxHeight: 460, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time / ID</th>
                  <th>Tool</th>
                  <th>Actor</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {audit.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted-text" style={{ textAlign: 'center', padding: 18 }}>
                      No audit log entries recorded yet.
                    </td>
                  </tr>
                ) : (
                  audit.map((entry) => (
                  <tr key={entry.audit_id}>
                    <td>
                      <div className="mono" style={{ fontSize: 11.5 }}>
                        {formatClockTime(entry.ts_ms)}
                      </div>
                      <div className="muted-text mono" style={{ fontSize: 10 }}>
                        {entry.audit_id}
                      </div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>
                        {entry.tool}
                      </div>
                      <StatusBadge
                        label={entry.dry_run ? 'dry_run' : entry.tier.split('_')[0]}
                        tone={entry.dry_run ? 'cyan' : tierTone(entry.tier)}
                        mono
                      />
                    </td>
                    <td className="mono muted-text" style={{ fontSize: 11 }}>
                      {entry.actor}
                    </td>
                    <td>
                      <StatusBadge
                        label={entry.outcome}
                        tone={
                          entry.outcome === 'executed'
                            ? 'emerald'
                            : entry.outcome === 'approval_required'
                              ? 'rose'
                              : entry.outcome === 'dry_run'
                                ? 'cyan'
                                : 'amber'
                        }
                        mono
                      />
                    </td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
