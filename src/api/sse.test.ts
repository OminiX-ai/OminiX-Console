import { describe, expect, it, vi } from 'vitest';
import { SseStreamParser, consumeSseStream, parseSseJson, type SseEvent } from './sse';

describe('SseStreamParser', () => {
  it('parses named events, multi-line data, ids, retry, and ignores heartbeat comments', () => {
    const parser = new SseStreamParser();
    const raw = [
      ': heartbeat 1766450000000',
      '',
      'id: 42',
      'retry: 3000',
      'event: topology',
      'data: {"cluster_epoch": 5,',
      'data: "nodes": []}',
      '',
      'event: ops_event',
      'data: {"event_type":"incident_opened"}',
      '',
      '',
    ].join('\n');

    const events = parser.feed(raw);
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({
      event: 'topology',
      data: '{"cluster_epoch": 5,\n"nodes": []}',
      id: '42',
      retry: 3000,
    });
    expect(parseSseJson<{ cluster_epoch: number }>(events[0])).toEqual({
      cluster_epoch: 5,
      nodes: [],
    });
    expect(events[1].event).toBe('ops_event');
    expect(parseSseJson<{ event_type: string }>(events[1])).toEqual({
      event_type: 'incident_opened',
    });
  });

  it('handles CRLF and arbitrary chunk splits across lines', () => {
    const parser = new SseStreamParser();
    expect(parser.feed('event: telem')).toEqual([]);
    expect(parser.feed('etry\r\ndata: {"ts_ms":')).toEqual([]);
    const out = parser.feed('12345}\r\n\r\n');
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      event: 'telemetry',
      data: '{"ts_ms":12345}',
    });
  });

  it('flushes trailing event on finish and handles [DONE] cleanly', () => {
    const parser = new SseStreamParser();
    expect(parser.feed('data: [DONE]\n\ndata: {"ok":true}')).toEqual([
      { event: 'message', data: '[DONE]' },
    ]);
    expect(parseSseJson({ event: 'message', data: '[DONE]' })).toBeNull();

    const flushed = parser.finish();
    expect(flushed).toEqual([{ event: 'message', data: '{"ok":true}' }]);
  });
});

describe('consumeSseStream', () => {
  it('streams chunks from ReadableStream with custom headers and delivers parsed SSE events', async () => {
    const encoder = new TextEncoder();
    const chunks = [
      ': heartbeat 100\n\nevent: topology\ndata: {"cluster_epoch":9}\n\n',
      'event: telemetry\ndata: {"cluster_epoch":10}\n\n',
    ];

    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const c of chunks) {
          controller.enqueue(encoder.encode(c));
        }
        controller.close();
      },
    });

    const mockFetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });
    });

    const received: SseEvent[] = [];
    const onOpen = vi.fn();

    const result = await consumeSseStream('http://127.0.0.1:8088/v1/ops/topology/stream', {
      headers: { Authorization: 'Bearer secret-token' },
      fetchImpl: mockFetch as unknown as typeof fetch,
      onOpen,
      onEvent: (evt) => received.push(evt),
    });

    expect(result.status).toBe(200);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(received).toHaveLength(2);
    expect(received[0].event).toBe('topology');
    expect(received[1].event).toBe('telemetry');

    const callInit = mockFetch.mock.calls[0]?.[1];
    const headers = (callInit?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer secret-token');
    expect(headers.Accept).toBe('text/event-stream');
  });
});
