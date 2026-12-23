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

describe('OminiX-Console Mission-Control Views & Interactive Workflows', () => {
  it('smoke renders all 5 views via navigation rail and displays metrics drawer', async () => {
    const user = userEvent.setup();
    renderConsole('topology');

    // View 1: Overview / Fleet Topology (React Flow canvas)
    expect(screen.getByRole('heading', { name: /Global Fleet Topology Map/i })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Global Fleet Topology Graph/i })).toBeInTheDocument();
    const fitBtns = screen.getAllByRole('button', { name: /Fit View/i });
    const resetBtn = screen.getByRole('button', { name: /Reset Layout/i });
    const miniMapBtn = screen.getByRole('button', { name: /MiniMap/i });
    expect(miniMapBtn).toHaveAttribute('aria-pressed', 'true');
    await user.click(miniMapBtn);
    expect(miniMapBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(fitBtns[fitBtns.length - 1]);
    await user.click(resetBtn);
    expect(screen.getByLabelText(/RoCE Pod pod-roce-910b1-ep16/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/L3 Origin Shield/i)).toBeInTheDocument();
    expect(screen.getAllByText(/184\.6 GB\/s RoCE/i).length).toBeGreaterThanOrEqual(1);

    // View 2: Multi-Model Residency
    await user.click(screen.getByRole('button', { name: /Model Residency/i }));
    expect(
      screen.getByRole('heading', { name: /Multi-Model Residency & On-Demand Control Matrix/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/DeepSeek-V4.1-Flash-1214 \+ Vision/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Mistral 5 Flash 422B/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/OminiX-H3 Realtime Duplex/i).length).toBeGreaterThan(0);

    // View 3: KDN Cache & Prefill-as-a-Service
    await user.click(screen.getByRole('button', { name: /KDN & Prefill/i }));
    expect(
      screen.getByRole('heading', { name: /KDN Cache & Prefill-as-a-Service Flow/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/L1 → L1\.5 → L2 → L3 Tiered Cache Hit Breakdown/i)).toBeInTheDocument();
    expect(screen.getByText(/NVFP4\/MXFP4 \+ Bitplane/i)).toBeInTheDocument();
    expect(screen.getByText(/OASP Pin Occupancy/i)).toBeInTheDocument();

    // View 4: Telemetry & OASP Tracer
    await user.click(screen.getByRole('button', { name: /Telemetry & OASP/i }));
    expect(
      screen.getByRole('heading', { name: /Telemetry & OASP Session \/ Request Tracer/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /TTFT Latency/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /ITL Latency/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /E2E Request Duration/i })).toBeInTheDocument();
    expect(screen.getByText(/DSpark Speculative Accept/i)).toBeInTheDocument();

    // View 5: AIOps Command Center
    await user.click(screen.getByRole('button', { name: /AIOps Center/i }));
    expect(screen.getByText(/octos Autonomous OpsLoop Command Center/i)).toBeInTheDocument();
    expect(screen.getByText(/Tier 2 Human-Approval Queue/i)).toBeInTheDocument();
    expect(screen.getByText(/Live Incident Timeline/i)).toBeInTheDocument();

    // Prometheus /metrics modal
    await user.click(screen.getByRole('button', { name: /\/metrics/i }));
    const dialog = await screen.findByRole('dialog', { name: /Prometheus Metrics Exposition/i });
    expect(within(dialog).getByText(/ominix_cluster_epoch/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Close metrics viewer/i }));
  });

  it('executes Cordon, Uncordon, Drain, and Leave actions in Overview Topology drawer', async () => {
    const user = userEvent.setup();
    renderConsole('topology');

    // Select ms004 ComputeNodeCard in React Flow canvas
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

  it('loads a Cold model on a selected node and unloads it via modal controls', async () => {
    const user = userEvent.setup();
    renderConsole('models');

    // Filter to OCR modality where OminiX-OCR-v2 starts Cold
    await user.click(screen.getByRole('button', { name: /^ocr$/i }));
    const catalogMatches = screen.getAllByText(/OminiX-OCR Document Vision/i);
    const row = catalogMatches[catalogMatches.length - 1].closest('tr')!;
    expect(within(row).getByText('COLD')).toBeInTheDocument();

    // Load on Node modal
    await user.click(within(row).getByRole('button', { name: /Load on Node/i }));
    const modal = screen.getByRole('dialog', { name: /Load Model on Node/i });
    await user.click(within(modal).getByRole('button', { name: /Confirm Load/i }));

    expect(within(row).getByText('READY')).toBeInTheDocument();

    // Unload modal
    await user.click(within(row).getByRole('button', { name: /^Unload$/i }));
    const unloadModal = screen.getByRole('dialog', { name: /Unload Model/i });
    await user.click(within(unloadModal).getByRole('button', { name: /Confirm Unload/i }));

    expect(within(row).getByText('COLD')).toBeInTheDocument();
  });

  it('filters OASP traces by group_id and expands turn-by-turn breakdown', async () => {
    const user = userEvent.setup();
    renderConsole('telemetry');

    const filterInput = screen.getByLabelText(/Filter OASP traces/i);
    await user.type(filterInput, 'grp_race_verifier_11');

    expect(screen.getByText('sess_eval_m5_b02')).toBeInTheDocument();
    expect(screen.queryByText('sess_voice_h3_7c1')).not.toBeInTheDocument();
    expect(screen.getByText(/Trace Drilldown: sess_eval_m5_b02/i)).toBeInTheDocument();
  });

  it('approves and rejects Tier 2 tickets, runs Ops Cycle, chats with dry-run plan, and executes tools', async () => {
    const user = userEvent.setup();
    renderConsole('aiops');

    // 1. Tier 2 Human-Approval Queue: Approve first pending ticket, reject second
    const approvalQueue = screen.getByLabelText(/Tier 2 Human-Approval Queue/i);
    const approveButtons = within(approvalQueue).getAllByRole('button', { name: /^Approve$/i });
    expect(approveButtons.length).toBe(2);

    await user.click(approveButtons[0]);
    expect(within(approvalQueue).getByText('EXECUTED')).toBeInTheDocument();

    const remainingReject = within(approvalQueue).getByRole('button', { name: /^Reject$/i });
    await user.click(remainingReject);
    expect(within(approvalQueue).getByText('REJECTED')).toBeInTheDocument();

    // 2. Manual Run Ops Cycle trigger
    await user.click(screen.getByRole('button', { name: /Run Ops Cycle/i }));
    expect(screen.getByText(/Latest OpsLoop Cycle/i)).toBeInTheDocument();

    // 3. Natural-Language Ops Chatbox with Dry-Run Preview
    const chatBox = screen.getByLabelText(/Ops Chat Prompt/i);
    await user.type(chatBox, 'Load OminiX-OCR-v2 onto ms002');
    await user.click(screen.getByRole('button', { name: /Send Ops Command/i }));
    expect(screen.getByText(/Planned Single-Flight placement of OminiX-OCR-v2/i)).toBeInTheDocument();

    // 4. Typed Tool Catalog: execute a Tier 2 tool and verify it queues a new pending approval
    const toolCatalog = screen.getByLabelText(/Typed Ops Tool Catalog/i);
    await user.click(within(toolCatalog).getByRole('button', { name: /cluster\.switch_mode/i }));
    await user.click(within(toolCatalog).getByRole('button', { name: /Dry-Run Preview/i }));
    expect(within(toolCatalog).getByText(/"status": "dry_run"/i)).toBeInTheDocument();

    await user.click(within(toolCatalog).getByRole('button', { name: /Execute Tool/i }));
    expect(within(toolCatalog).getByText(/"status": "approval_required"/i)).toBeInTheDocument();
    expect(within(approvalQueue).getByText('1 pending')).toBeInTheDocument();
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

    expect(await screen.findByText(/LIVE SSE STREAM/i)).toBeInTheDocument();
    expect((await screen.findAllByText(/#98/)).length).toBeGreaterThanOrEqual(2);

    const drawer = screen.getByLabelText(/Node Detail Drawer/i);
    await user.click(within(drawer).getByRole('button', { name: /^Cordon$/i }));
    expect(cordonSpy).toHaveBeenCalledWith('bms-910b1-01', true);

    await user.click(screen.getByRole('button', { name: /AIOps Center/i }));
    const approvalQueue = screen.getByLabelText(/Tier 2 Human-Approval Queue/i);
    const approveBtns = within(approvalQueue).getAllByRole('button', { name: /^Approve$/i });
    await user.click(approveBtns[0]);
    expect(approveSpy).toHaveBeenCalledWith('apr_91', 'console-operator');
  });
});
