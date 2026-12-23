import { describe, expect, it, vi } from 'vitest';
import { OminiXApiClient, OminiXApiError } from './client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('OminiXApiClient', () => {
  it('calls topology, cluster node lifecycle, model load/unload, and approval endpoints with Bearer auth', async () => {
    const requests: Array<{ url: string; method: string; body?: unknown; auth?: string }> = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ url, method, body: parsedBody, auth: headers.Authorization });

      if (url.endsWith('/v1/ops/topology')) {
        return jsonResponse({
          api_version: 'v1',
          cluster_epoch: 12,
          ts_ms: 1000,
          nodes: [],
          pods: [],
          links: [],
        });
      }
      if (url.includes('/v1/cluster/nodes/ms004/cordon')) {
        return jsonResponse({ ok: true, node_id: 'ms004', state: 'cordoned', cluster_epoch: 13 });
      }
      if (url.includes('/v1/cluster/nodes/ms004/drain')) {
        return jsonResponse({
          ok: true,
          node_id: 'ms004',
          state: 'draining',
          evicted_replicas: ['wk-1'],
        });
      }
      if (url.includes('/v1/cluster/nodes/ms004/leave')) {
        return jsonResponse({ ok: true, node_id: 'ms004', remaining_nodes: 3 });
      }
      if (url.endsWith('/v1/models/load')) {
        return jsonResponse({ ok: true, state: 'ready', model_id: 'OminiX-OCR-v2', node_id: 'ms002' });
      }
      if (url.endsWith('/v1/models/unload')) {
        return jsonResponse({ ok: true, status: 'unloaded' });
      }
      if (url.includes('/v1/ops/approvals/apr_91/approve')) {
        return jsonResponse({ ok: true, approval: { approval_id: 'apr_91', status: 'executed' } });
      }
      if (url.includes('/v1/ops/approvals/apr_92/reject')) {
        return jsonResponse({ ok: true, approval: { approval_id: 'apr_92', status: 'rejected' } });
      }
      return jsonResponse({ error: { message: 'not found' } }, 404);
    });

    const client = new OminiXApiClient({
      baseUrl: 'http://127.0.0.1:8088/',
      apiKey: 'test-key-123',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const topo = await client.getTopology();
    expect(topo.cluster_epoch).toBe(12);

    const cordon = await client.cordonNode('ms004', true);
    expect(cordon.state).toBe('cordoned');

    const drain = await client.drainNode('ms004', false);
    expect(drain.evicted_replicas).toEqual(['wk-1']);

    const leave = await client.leaveNode('ms004', 'maintenance', false);
    expect(leave.remaining_nodes).toBe(3);

    const load = await client.loadModel({ model: 'OminiX-OCR-v2', node_id: 'ms002', model_type: 'ocr' });
    expect(load.state).toBe('ready');

    await client.unloadModel({ model: 'OminiX-OCR-v2', node_id: 'ms002', force: true });
    await client.approveTicket('apr_91', 'sre-alice');
    await client.rejectTicket('apr_92', 'sre-alice');

    expect(requests.every((r) => r.auth === 'Bearer test-key-123')).toBe(true);
    expect(requests[1]).toMatchObject({
      url: 'http://127.0.0.1:8088/v1/cluster/nodes/ms004/cordon',
      method: 'POST',
      body: { cordoned: true },
    });
    expect(requests[4]).toMatchObject({
      url: 'http://127.0.0.1:8088/v1/models/load',
      method: 'POST',
      body: { model: 'OminiX-OCR-v2', node_id: 'ms002', model_type: 'ocr' },
    });
    expect(requests[6]).toMatchObject({
      url: 'http://127.0.0.1:8088/v1/ops/approvals/apr_91/approve',
      method: 'POST',
      body: { decided_by: 'sre-alice' },
    });
  });

  it('automatically falls back from /v1/ops/agent/* to /v1/ops/cycle and /v1/ops/chat on 404', async () => {
    const calledUrls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.endsWith('/v1/ops/agent/diagnose') || url.endsWith('/v1/ops/agent/chat')) {
        return jsonResponse({ error: { message: 'not found' } }, 404);
      }
      if (url.endsWith('/v1/ops/cycle')) {
        return jsonResponse({
          report: { ts_ms: 1, cluster_epoch: 9, anomalies_detected: 0, diagnoses: [] },
        });
      }
      if (url.endsWith('/v1/ops/chat')) {
        return jsonResponse({
          ok: true,
          runtime: 'octos',
          model_used: 'Qwen4-35B-A3B',
          reply: 'Plan ready',
          planned_actions: [],
          tool_results: [],
        });
      }
      return jsonResponse({}, 404);
    });

    const client = new OminiXApiClient({
      baseUrl: '',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const cycle = await client.runOpsCycle();
    expect(cycle.cluster_epoch).toBe(9);

    const chat = await client.chatOps({ prompt: 'inspect topology', dry_run: true });
    expect(chat.reply).toBe('Plan ready');

    expect(calledUrls).toEqual([
      '/v1/ops/agent/diagnose',
      '/v1/ops/cycle',
      '/v1/ops/agent/chat',
      '/v1/ops/chat',
    ]);
  });

  it('raises OminiXApiError with parsed backend message on non-OK responses', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse(
        { error: { message: 'approval is not pending', type: 'approval_not_pending' } },
        409,
      ),
    );
    const client = new OminiXApiClient({
      baseUrl: 'http://127.0.0.1:8088',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(client.approveTicket('apr_91')).rejects.toMatchObject({
      name: 'OminiXApiError',
      status: 409,
      code: 'approval_not_pending',
      message: 'approval is not pending',
    } satisfies Partial<OminiXApiError>);
  });

  it('subscribes to SSE stream and dispatches parsed JSON events', async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('event: topology\ndata: {"cluster_epoch":77,"nodes":[]}\n\n'),
        );
      },
    });

    const mockFetch = vi.fn(async () => {
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });
    });

    const client = new OminiXApiClient({
      baseUrl: 'http://127.0.0.1:8088',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const states: string[] = [];
    const received = await new Promise<{ payload: { cluster_epoch: number }; eventName: string }>(
      (resolve) => {
        const handle = client.subscribeStream<{ cluster_epoch: number }>('/v1/ops/topology/stream', {
          onStateChange: (s) => states.push(s),
          onMessage: (payload, eventName) => {
            handle.close();
            resolve({ payload, eventName });
          },
        });
      },
    );

    expect(received.eventName).toBe('topology');
    expect(received.payload.cluster_epoch).toBe(77);
    expect(states).toContain('connected_sse');
  });
});
