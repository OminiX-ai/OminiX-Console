import React, { useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Play,
  Send,
  XCircle,
} from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { useI18n } from '../i18n';
import {
  StatusBadge,
  severityTone,
  tierTone,
} from '../components/StatusBadge';
import type {
  OpsAgentResponse,
  OpsToolCallResult,
  OpsToolDescriptor,
} from '../types/ominix';
import { formatClockTime, formatRelativeTime } from '../utils/format';

const OPS_PHASES = ['detect', 'diagnose', 'plan', 'act', 'verify', 'postmortem'];

type WorkbenchTab = 'incidents' | 'tools' | 'audit';

interface ChatTurn {
  id: string;
  prompt: string;
  dryRun: boolean;
  response: OpsAgentResponse;
  ts_ms: number;
}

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
  const { t, translateState, translateTier, translatePhase } = useI18n();

  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('incidents');
  const [cycleRunning, setCycleRunning] = useState(false);

  // Copilot Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatDryRun, setChatDryRun] = useState(true);
  const [chatEscalate, setChatEscalate] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);

  // Tool Catalog state
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [selectedTool, setSelectedTool] = useState<OpsToolDescriptor | null>(
    () => tools[0] ?? null,
  );
  const [toolArgsJson, setToolArgsJson] = useState<string>('{}');
  const [toolResult, setToolResult] = useState<OpsToolCallResult | null>(null);
  const [toolError, setToolError] = useState<string | null>(null);
  const [toolBusy, setToolBusy] = useState(false);

  const quickPrompts = useMemo(
    () => [t('aiops.qp1'), t('aiops.qp2'), t('aiops.qp3'), t('aiops.qp4')],
    [t],
  );

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'pending'),
    [approvals],
  );
  const filteredTools = useMemo(
    () => (tierFilter === 'all' ? tools : tools.filter((tool) => tool.tier === tierFilter)),
    [tools, tierFilter],
  );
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
    if (
      tool.name === 'node.inspect_hardware' ||
      tool.name === 'node.cordon' ||
      tool.name === 'node.uncordon'
    ) {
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
      setToolError(t('aiops.args_invalid'));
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
    <div className="aiops-split">
      {/* Left 58%: Unified Linear-Style Tabbed Workbench */}
      <section className="aiops-pane" aria-label={t('nav.aiops')}>
        <div className="tab-strip" role="tablist" aria-label={t('nav.aiops')}>
          <button
            type="button"
            role="tab"
            aria-selected={workbenchTab === 'incidents'}
            className={`pill-tab ${workbenchTab === 'incidents' ? 'active' : ''}`}
            onClick={() => setWorkbenchTab('incidents')}
          >
            {t('aiops.tab_incidents')}
            {pendingApprovals.length > 0 && (
              <span className="pill-tab-count mono">{pendingApprovals.length}</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workbenchTab === 'tools'}
            className={`pill-tab ${workbenchTab === 'tools' ? 'active' : ''}`}
            onClick={() => setWorkbenchTab('tools')}
          >
            {t('aiops.tab_tools')}
            <span className="muted-text mono" style={{ fontSize: 11 }}>
              ({tools.length})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workbenchTab === 'audit'}
            className={`pill-tab ${workbenchTab === 'audit' ? 'active' : ''}`}
            onClick={() => setWorkbenchTab('audit')}
          >
            {t('aiops.tab_audit')}
            <span className="muted-text mono" style={{ fontSize: 11 }}>
              ({audit.length})
            </span>
          </button>
        </div>

        {/* Tab 1: Incidents & Tier-2 Human Approvals */}
        {workbenchTab === 'incidents' && (
          <div className="pane-scroll">
            <div aria-label={t('aiops.approvals_aria')}>
              <div className="section-header" style={{ padding: '11px 18px' }}>
                <span className="inspector-label">
                  {t('aiops.approvals_header', { count: pendingApprovals.length })}
                </span>
                <span className="muted-text mono">/v1/ops/approvals</span>
              </div>
              {approvals.length === 0 ? (
                <div className="list-row">
                  <p className="muted-text">{t('aiops.approvals_empty')}</p>
                </div>
              ) : (
                approvals.map((apr) => (
                  <div
                    key={apr.approval_id}
                    className={`list-row ${apr.status === 'pending' ? 'list-row-approval' : ''}`}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong className="mono">{apr.tool}</strong>
                        <span className="muted-text mono">{apr.approval_id}</span>
                        <StatusBadge
                          label={translateState(apr.status).toUpperCase()}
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

                      {apr.status === 'pending' ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={() => void decideApproval(apr.approval_id, true)}
                          >
                            <CheckCircle2 size={13} /> {t('aiops.approve')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => void decideApproval(apr.approval_id, false)}
                          >
                            <XCircle size={13} /> {t('aiops.reject')}
                          </button>
                        </div>
                      ) : (
                        <span className="muted-text mono" style={{ fontSize: 11 }}>
                          {t('aiops.decided_by', { actor: apr.decided_by ?? 'operator' })}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: 12.5 }}>{apr.impact_summary}</div>
                    <div className="muted-text mono" style={{ fontSize: 11 }}>
                      {t('aiops.args_prefix')} {JSON.stringify(apr.args)} · {t('aiops.rollback')}{' '}
                      {apr.rollback_plan}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div aria-label={t('aiops.incidents_aria')}>
              <div
                className="section-header"
                style={{
                  padding: '11px 18px',
                  borderTop: '1px solid var(--border-hairline)',
                }}
              >
                <span className="inspector-label">
                  {t('aiops.incidents_header', { count: incidents.length })}
                </span>
                <span className="muted-text mono">/v1/ops/incidents</span>
              </div>

              {incidents.length === 0 ? (
                <div className="list-row">
                  <p className="muted-text">{t('aiops.incidents_empty')}</p>
                </div>
              ) : (
                incidents.map((inc) => {
                  const seenPhases = new Set(inc.timeline.map((item) => item.phase.toLowerCase()));
                  return (
                    <div key={inc.incident_id} className="list-row">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <strong className="mono">{inc.incident_id}</strong>
                          <StatusBadge
                            label={translateState(inc.severity).toUpperCase()}
                            tone={severityTone(inc.severity)}
                            mono
                          />
                          <StatusBadge
                            label={translateState(inc.status).toUpperCase()}
                            tone={
                              inc.status === 'resolved'
                                ? 'emerald'
                                : inc.status === 'mitigating'
                                  ? 'amber'
                                  : 'rose'
                            }
                            mono
                          />
                          <span className="muted-text mono">
                            {inc.target} · {formatRelativeTime(inc.updated_at_ms)}
                          </span>
                        </div>
                        {inc.status !== 'resolved' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-success"
                            onClick={() => void resolveIncident(inc.incident_id)}
                          >
                            {t('aiops.resolve')}
                          </button>
                        )}
                      </div>

                      <div style={{ fontSize: 13, fontWeight: 540 }}>{inc.summary}</div>
                      {inc.diagnosis && <p className="muted-text">{inc.diagnosis}</p>}

                      <div className="phase-stepper" aria-label="Incident lifecycle phases">
                        {OPS_PHASES.map((phase) => {
                          const hit =
                            seenPhases.has(phase) ||
                            (phase === 'act' && seenPhases.has('propose'));
                          return (
                            <span key={phase} className={`phase-node ${hit ? 'hit' : ''}`}>
                              {translatePhase(phase)}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Typed Ops Tool Catalog */}
        {workbenchTab === 'tools' && (
          <div className="pane-scroll" aria-label={t('aiops.tools_aria')}>
            <div className="section-header" style={{ padding: '11px 18px' }}>
              <div className="chip-row">
                {['all', 'tier0_read_only', 'tier1_self_heal', 'tier2_approval_required'].map(
                  (tierKey) => (
                    <button
                      key={tierKey}
                      type="button"
                      className={`chip mono ${tierFilter === tierKey ? 'active' : ''}`}
                      onClick={() => setTierFilter(tierKey)}
                    >
                      {tierKey === 'all' ? t('aiops.all_tiers') : tierKey.split('_')[0]}
                    </button>
                  ),
                )}
              </div>
              <span className="muted-text mono">/v1/ops/tools</span>
            </div>

            {filteredTools.length === 0 ? (
              <div className="list-row">
                <p className="muted-text">{t('aiops.tools_empty')}</p>
              </div>
            ) : (
              <>
                <div style={{ maxHeight: 240, overflowY: 'auto', borderBottom: '1px solid var(--border-hairline)' }}>
                  {filteredTools.map((tool) => (
                    <button
                      key={tool.name}
                      type="button"
                      className="list-row clickable"
                      style={{
                        width: '100%',
                        border: 'none',
                        borderBottom: '1px solid var(--border-hairline)',
                        textAlign: 'left',
                        cursor: 'pointer',
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 18px',
                        background:
                          activeTool?.name === tool.name
                            ? 'var(--badge-cyan-bg)'
                            : 'transparent',
                        color: 'var(--text-primary)',
                      }}
                      onClick={() => handleSelectTool(tool)}
                    >
                      <span className="mono" style={{ fontSize: 12.5 }}>
                        {tool.name}
                      </span>
                      <StatusBadge
                        label={translateTier(tool.tier)}
                        tone={tierTone(tool.tier)}
                        mono
                      />
                    </button>
                  ))}
                </div>

                {activeTool && (
                  <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong className="mono">{activeTool.name}</strong>
                      <StatusBadge
                        label={translateTier(activeTool.tier)}
                        tone={tierTone(activeTool.tier)}
                        mono
                      />
                    </div>
                    <p className="muted-text">{activeTool.description}</p>
                    <label className="field-label">
                      {t('aiops.args_label')}
                      <textarea
                        className="textarea mono"
                        rows={3}
                        value={toolArgsJson}
                        onChange={(e) => setToolArgsJson(e.target.value)}
                      />
                    </label>
                    {toolError && <div className="tone-rose" style={{ fontSize: 12 }}>{toolError}</div>}
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={toolBusy}
                        onClick={() => void handleInvokeTool(true)}
                      >
                        {t('aiops.dry_run_btn')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={toolBusy}
                        onClick={() => void handleInvokeTool(false)}
                      >
                        {t('aiops.execute_btn')}
                      </button>
                    </div>
                    {toolResult && (
                      <pre className="code-block">{JSON.stringify(toolResult, null, 2)}</pre>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab 3: Immutable Audit Log */}
        {workbenchTab === 'audit' && (
          <div className="pane-scroll" aria-label={t('aiops.audit_aria')}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('aiops.audit_col_time')}</th>
                  <th>{t('aiops.audit_col_tool')}</th>
                  <th>{t('aiops.audit_col_actor')}</th>
                  <th>{t('aiops.audit_col_outcome')}</th>
                </tr>
              </thead>
              <tbody>
                {audit.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted-text" style={{ textAlign: 'center', padding: 26 }}>
                      {t('aiops.audit_empty')}
                    </td>
                  </tr>
                ) : (
                  audit.map((entry) => (
                    <tr key={entry.audit_id}>
                      <td>
                        <div className="mono" style={{ fontSize: 11.5 }}>
                          {formatClockTime(entry.ts_ms)}
                        </div>
                        <div className="muted-text mono" style={{ fontSize: 10.5 }}>
                          {entry.audit_id}
                        </div>
                      </td>
                      <td>
                        <div className="mono" style={{ fontWeight: 600 }}>
                          {entry.tool}
                        </div>
                        <StatusBadge
                          label={entry.dry_run ? t('aiops.dry_run_tag') : entry.tier.split('_')[0]}
                          tone={entry.dry_run ? 'cyan' : tierTone(entry.tier)}
                          mono
                        />
                      </td>
                      <td className="mono muted-text" style={{ fontSize: 11.5 }}>
                        {entry.actor}
                      </td>
                      <td>
                        <StatusBadge
                          label={translateState(entry.outcome)}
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
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Right 42%: Dedicated octos Autonomous Ops Copilot */}
      <section className="aiops-pane" aria-label={t('aiops.copilot_aria')}>
        <div className="section-header" style={{ padding: '12px 16px' }}>
          <div>
            <h2 className="section-title">
              <Bot size={15} /> {t('aiops.copilot_title')}
            </h2>
            <p className="muted-text mono" style={{ fontSize: 11 }}>
              {manifest.ops_loop.primary_model} → {manifest.ops_loop.escalation_model}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={cycleRunning}
            onClick={() => void handleRunCycle()}
          >
            <Play size={12} /> {cycleRunning ? t('aiops.running_cycle') : t('aiops.run_cycle')}
          </button>
        </div>

        <div className="pane-scroll">
          {lastCycleReport && (
            <div className="list-row" style={{ background: 'var(--badge-cyan-bg)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="mono tone-cyan" style={{ fontSize: 12, fontWeight: 620 }}>
                  {t('aiops.cycle_banner', {
                    epoch: lastCycleReport.cluster_epoch,
                    count: lastCycleReport.anomalies_detected,
                  })}
                </span>
                <span className="muted-text mono">{formatClockTime(lastCycleReport.ts_ms)}</span>
              </div>
              {lastCycleReport.diagnoses.length === 0 ? (
                <p className="muted-text">{t('aiops.cycle_healthy')}</p>
              ) : (
                lastCycleReport.diagnoses.map((d) => (
                  <div key={d.incident_id} style={{ fontSize: 12.5 }}>
                    <strong className="mono">{d.incident_id}</strong> ({d.target}): {d.root_cause}
                  </div>
                ))
              )}
            </div>
          )}

          {chatHistory.length === 0 ? (
            <div style={{ padding: '24px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p className="muted-text">{t('aiops.copilot_welcome')}</p>
              <div className="chip-row">
                {quickPrompts.map((qp) => (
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
            </div>
          ) : (
            chatHistory.map((turn) => (
              <div key={turn.id} className="list-row">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 12.5 }}>{turn.prompt}</strong>
                  <StatusBadge
                    label={`${turn.response.model_used} · ${turn.dryRun ? t('aiops.dry_run_tag') : t('aiops.exec_tag')}`}
                    tone={turn.dryRun ? 'cyan' : 'emerald'}
                    mono
                  />
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {turn.response.reply}
                </div>
                {turn.response.planned_actions.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {turn.response.planned_actions.map((act, idx) => (
                      <div
                        key={`${act.tool}-${idx}`}
                        className="mono"
                        style={{
                          fontSize: 11,
                          padding: '5px 8px',
                          borderRadius: 5,
                          background: 'var(--bg-control)',
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        <strong>{act.tool}</strong> {JSON.stringify(act.args)}{' '}
                        <span className="muted-text">— {act.reason}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <form className="copilot-composer" onSubmit={(e) => void handleSendChat(e)}>
          <textarea
            className="textarea"
            rows={2}
            placeholder={t('aiops.prompt_placeholder')}
            aria-label={t('aiops.prompt_aria')}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div className="row-actions" style={{ gap: 12 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={chatDryRun}
                  onChange={(e) => setChatDryRun(e.target.checked)}
                />
                {t('aiops.dry_run_toggle')}
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={chatEscalate}
                  onChange={(e) => setChatEscalate(e.target.checked)}
                />
                {t('aiops.escalate_toggle')}
              </label>
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={chatBusy}>
              <Send size={13} /> {chatBusy ? t('aiops.planning_btn') : t('aiops.send_btn')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
