import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OminiXApiClient } from '../api/client';
import { createInitialSimulatedState } from '../simulation/fleetSimulator';
import { ConsoleProvider } from '../context/ConsoleContext';
import { ConsoleShell } from '../App';
import type { ConsoleTab } from '../types/ominix';

function renderConsole(initialTab: ConsoleTab = 'topology') {
  return render(
    <ConsoleProvider initialMode="demo" disableTick>
      <ConsoleShell initialTab={initialTab} />
    </ConsoleProvider>,
  );
}

describe('OminiX-Console Contemporary UX Views & Interactive Workflows', () => {
  it('navigates all 5 views from the unified 52px top bar and opens on-demand Nodes Table & /metrics', async () => {
    const user = userEvent.setup();
    renderConsole('topology');

    // View 1: Full-Viewport React Flow Topology — Inspector Drawer hidden by default!
    expect(screen.getByRole('region', { name: /Global Fleet Topology Graph/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Fleet Vitals/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Node Detail Drawer/i)).not.toBeInTheDocument();

    const fitBtn = screen.getByRole('button', { name: /Fit View/i });
    const resetBtn = screen.getByRole('button', { name: /Reset Layout/i });
    const miniMapBtn = screen.getByRole('button', { name: /MiniMap/i });
    expect(miniMapBtn).toHaveAttribute('aria-pressed', 'true');
    await user.click(miniMapBtn);
    expect(miniMapBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(fitBtn);
    await user.click(resetBtn);
    expect(screen.getByLabelText(/RoCE Pod pod-roce-910b1-ep16/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/L3 Origin Shield/i)).toBeInTheDocument();

    // Open on-demand Nodes Table sheet from bottom dock and close it
    await user.click(screen.getByRole('button', { name: /Nodes Table/i }));
    const nodesSheet = screen.getByRole('dialog', { name: /Registered Cluster Nodes/i });
    expect(within(nodesSheet).getByText('ms004')).toBeInTheDocument();
    await user.click(within(nodesSheet).getByRole('button', { name: /Close nodes table/i }));

    // View 2: Models
    await user.click(screen.getByRole('button', { name: /^Models$/i }));
    expect(screen.getByLabelText(/Model Residency Matrix/i)).toBeInTheDocument();
    expect(screen.getByText(/DeepSeek-V4.1-Flash-1214 \+ Vision/i)).toBeInTheDocument();
    expect(screen.getByText(/Mistral 5 Flash 422B/i)).toBeInTheDocument();
    expect(screen.getByText(/OminiX-H3 Realtime Duplex/i)).toBeInTheDocument();

    // View 3: KDN
    await user.click(screen.getByRole('button', { name: /^KDN$/i }));
    expect(screen.getByText(/4-Tier KDN Cache Waterfall/i)).toBeInTheDocument();
    expect(screen.getByText(/NVFP4\/MXFP4 \+ Bitplane/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/OASP Pin Occupancy Bar/i)).toBeInTheDocument();

    // View 4: Telemetry
    await user.click(screen.getByRole('button', { name: /^Telemetry$/i }));
    expect(screen.getByRole('img', { name: /TTFT \/ ITL Latency/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /KDN Transfer Throughput/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /APC Prefix Cache Hit %/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /OASP Pin Occupancy & DSpark/i })).toBeInTheDocument();

    // View 5: AIOps (2-column Linear split)
    await user.click(screen.getByRole('button', { name: /AIOps/i }));
    expect(screen.getByText(/octos Autonomous Ops Copilot/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Tier 2 Human-Approval Queue/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Live Incident Timeline/i)).toBeInTheDocument();

    // Prometheus /metrics modal from top bar icon button
    await user.click(screen.getByRole('button', { name: /Prometheus metrics/i }));
    const dialog = await screen.findByRole('dialog', { name: /Prometheus Metrics Exposition/i });
    expect(within(dialog).getByText(/ominix_cluster_epoch/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Close metrics viewer/i }));
  });

  it('opens on-demand slide-over Node Inspector on card click and runs Cordon, Uncordon, Drain, and Leave', async () => {
    const user = userEvent.setup();
    renderConsole('topology');

    // Inspector hidden until clicked
    expect(screen.queryByLabelText(/Node Detail Drawer/i)).not.toBeInTheDocument();

    // Click ms004 ComputeNodeCard -> Inspector slides open
    fireEvent.click(screen.getByRole('button', { name: /Inspect node ms004/i }));
    const drawer = screen.getByLabelText(/Node Detail Drawer/i);
    expect(within(drawer).getByText('ms004')).toBeInTheDocument();
    expect(within(drawer).getByText(/179\.6 \/ 256 GiB/i)).toBeInTheDocument();

    // Cordon -> Uncordon -> Drain -> Leave
    await user.click(within(drawer).getByRole('button', { name: /^Cordon$/i }));
    expect(within(drawer).getByText('CORDONED')).toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: /Uncordon/i }));
    expect(within(drawer).getByText('READY')).toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: /^Drain$/i }));
    expect(within(drawer).getByText('DRAINING')).toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: /^Leave$/i }));
    await user.click(within(drawer).getByRole('button', { name: /Confirm Leave/i }));
    expect(screen.queryByRole('button', { name: /Inspect node ms004/i })).not.toBeInTheDocument();
  });

  it('loads a Cold model on a selected node and unloads it via unified residency table', async () => {
    const user = userEvent.setup();
    renderConsole('models');

    // Filter to Vision where OminiX-OCR-v2 starts Cold
    await user.click(screen.getByRole('button', { name: /^Vision$/i }));
    const row = screen.getByText(/OminiX-OCR Document Vision/i).closest('tr')!;
    expect(within(row).getByText('COLD')).toBeInTheDocument();

    // Load modal
    await user.click(within(row).getByRole('button', { name: /^Load$/i }));
    const modal = screen.getByRole('dialog', { name: /Load Model on Node/i });
    await user.click(within(modal).getByRole('button', { name: /Confirm Load/i }));

    expect(within(row).getByText('READY')).toBeInTheDocument();

    // Unload modal
    await user.click(within(row).getByRole('button', { name: /^Unload$/i }));
    const unloadModal = screen.getByRole('dialog', { name: /Unload Model/i });
    await user.click(within(unloadModal).getByRole('button', { name: /Confirm Unload/i }));

    expect(within(row).getByText('COLD')).toBeInTheDocument();
  });

  it('filters OASP traces by group_id and expands inline turn-by-turn breakdown', async () => {
    const user = userEvent.setup();
    renderConsole('telemetry');

    const filterInput = screen.getByLabelText(/Filter OASP traces/i);
    await user.type(filterInput, 'grp_race_verifier_11');

    expect(screen.getByText('sess_eval_m5_b02')).toBeInTheDocument();
    expect(screen.queryByText('sess_voice_h3_7c1')).not.toBeInTheDocument();
    expect(screen.getByText(/Trace Drilldown: sess_eval_m5_b02/i)).toBeInTheDocument();
  });

  it('handles Tier-2 approvals, Ops Cycle, Copilot chat, and Ops Tool Catalog tab in AIOps workbench', async () => {
    const user = userEvent.setup();
    renderConsole('aiops');

    // 1. Tier-2 Human-Approval Queue: Approve first, Reject second
    const approvalQueue = screen.getByLabelText(/Tier 2 Human-Approval Queue/i);
    const approveButtons = within(approvalQueue).getAllByRole('button', { name: /^Approve$/i });
    expect(approveButtons.length).toBe(2);

    await user.click(approveButtons[0]);
    expect(within(approvalQueue).getByText('EXECUTED')).toBeInTheDocument();

    const remainingReject = within(approvalQueue).getByRole('button', { name: /^Reject$/i });
    await user.click(remainingReject);
    expect(within(approvalQueue).getByText('REJECTED')).toBeInTheDocument();

    // 2. Run 6-Phase Ops Cycle in Copilot
    await user.click(screen.getByRole('button', { name: /Run 6-Phase Ops Cycle/i }));
    expect(screen.getByText(/Latest OpsLoop Cycle/i)).toBeInTheDocument();

    // 3. Natural-Language Copilot Chat with Dry-Run Preview
    const chatBox = screen.getByLabelText(/Ops Chat Prompt/i);
    await user.type(chatBox, 'Load OminiX-OCR-v2 onto ms002');
    await user.click(screen.getByRole('button', { name: /Send Ops Command/i }));
    expect(screen.getByText(/Planned Single-Flight placement of OminiX-OCR-v2/i)).toBeInTheDocument();

    // 4. Switch Left Workbench to Ops Tool Catalog tab -> execute Tier 2 tool -> queues approval
    await user.click(screen.getByRole('tab', { name: /Ops Tool Catalog/i }));
    const toolCatalog = screen.getByLabelText(/Typed Ops Tool Catalog/i);
    await user.click(within(toolCatalog).getByRole('button', { name: /cluster\.switch_mode/i }));
    await user.click(within(toolCatalog).getByRole('button', { name: /Dry-Run Preview/i }));
    expect(within(toolCatalog).getByText(/"status": "dry_run"/i)).toBeInTheDocument();

    await user.click(within(toolCatalog).getByRole('button', { name: /Execute Tool/i }));
    expect(within(toolCatalog).getByText(/"status": "approval_required"/i)).toBeInTheDocument();

    // Switch back to Incidents & Approvals and verify 1 pending ticket queued
    await user.click(screen.getByRole('tab', { name: /Incidents & Tier-2 Approvals/i }));
    expect(screen.getByText(/Tier-2 Human Approval Queue \(1 pending\)/i)).toBeInTheDocument();
  });

  it('connects to Live OminiX-API v2 mode and delegates node cordon + approval actions to API client', async () => {
    const user = userEvent.setup();
    const sim = createInitialSimulatedState();
    const cordonSpy = vi.fn(async () => ({
      ok: true,
      node_id: 'bms-910b1-01',
      state: 'cordoned' as const,
      cluster_epoch: 99,
    }));
    const approveSpy = vi.fn(async () => ({
      ok: true,
      approval: { ...sim.approvals[0], status: 'executed' as const },
    }));

    const fakeClient = {
      getBaseUrl: () => 'http://127.0.0.1:8088',
      getOpsVersion: vi.fn(async () => sim.manifest),
      getTopology: vi.fn(async () => ({ ...sim.topology, cluster_epoch: 98 })),
      getOpsModels: vi.fn(async () => ({
        api_version: 'v1',
        models: sim.models,
        kdn: {
          replicas: sim.replicas,
          metrics: sim.routerMetrics,
          data_plane: sim.dataPlane,
        },
      })),
      getTelemetry: vi.fn(async () => ({ ...sim.telemetry, cluster_epoch: 98 })),
      getIncidents: vi.fn(async () => sim.incidents),
      getApprovals: vi.fn(async () => sim.approvals),
      getAudit: vi.fn(async () => sim.audit),
      getTools: vi.fn(async () => sim.tools),
      cordonNode: cordonSpy,
      approveTicket: approveSpy,
      subscribeStream: vi.fn((_path: string, cbs: { onStateChange?: (s: string) => void }) => {
        cbs.onStateChange?.('connected_sse');
        return { close: vi.fn() };
      }),
    } as unknown as OminiXApiClient;

    render(
      <ConsoleProvider initialMode="live" apiClient={fakeClient} disableTick>
        <ConsoleShell initialTab="topology" />
      </ConsoleProvider>,
    );

    expect(await screen.findByText(/SSE · /i)).toBeInTheDocument();
    expect(await screen.findByText(/#98/)).toBeInTheDocument();

    // Open slide-over inspector by clicking bms-910b1-01 node card
    fireEvent.click(screen.getByRole('button', { name: /Inspect node bms-910b1-01/i }));
    const drawer = screen.getByLabelText(/Node Detail Drawer/i);
    await user.click(within(drawer).getByRole('button', { name: /^Cordon$/i }));
    expect(cordonSpy).toHaveBeenCalledWith('bms-910b1-01', true);

    await user.click(screen.getByRole('button', { name: /AIOps/i }));
    const approvalQueue = screen.getByLabelText(/Tier 2 Human-Approval Queue/i);
    const approveBtns = within(approvalQueue).getAllByRole('button', { name: /^Approve$/i });
    await user.click(approveBtns[0]);
    expect(approveSpy).toHaveBeenCalledWith('apr_91', 'console-operator');
  });
});
