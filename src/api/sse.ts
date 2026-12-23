/**
 * Incremental Server-Sent Events (SSE) parser and fetch-backed streaming client.
 * Supports multi-line `data:` fields, named `event:` frames, `id:`, `retry:`,
 * heartbeat comments (`: ping`), and arbitrary TCP/ReadableStream chunk boundaries.
 */

export interface SseEvent {
  event: string;
  data: string;
  id?: string;
  retry?: number;
}

export class SseStreamParser {
  private buffer = '';
  private eventName = 'message';
  private dataLines: string[] = [];
  private lastEventId: string | undefined;
  private retryMs: number | undefined;

  /** Feed a decoded UTF-8 text chunk and return all complete SSE events parsed so far. */
  feed(chunk: string): SseEvent[] {
    this.buffer += chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const events: SseEvent[] = [];

    let newlineIndex = this.buffer.indexOf('\n');
    while (newlineIndex !== -1) {
      const line = this.buffer.slice(0, newlineIndex);
      this.buffer = this.buffer.slice(newlineIndex + 1);

      if (line === '') {
        const flushed = this.flushEvent();
        if (flushed) {
          events.push(flushed);
        }
      } else if (line.startsWith(':')) {
        // SSE comment / heartbeat line (e.g. ": keep-alive"), intentionally ignored.
      } else {
        const colonIdx = line.indexOf(':');
        let field: string;
        let value: string;
        if (colonIdx === -1) {
          field = line;
          value = '';
        } else {
          field = line.slice(0, colonIdx);
          value = line.slice(colonIdx + 1);
          if (value.startsWith(' ')) {
            value = value.slice(1);
          }
        }

        switch (field) {
          case 'event':
            this.eventName = value || 'message';
            break;
          case 'data':
            this.dataLines.push(value);
            break;
          case 'id':
            if (!value.includes('\0')) {
              this.lastEventId = value;
            }
            break;
          case 'retry': {
            const parsed = Number.parseInt(value, 10);
            if (Number.isFinite(parsed) && parsed >= 0) {
              this.retryMs = parsed;
            }
            break;
          }
          default:
            break;
        }
      }

      newlineIndex = this.buffer.indexOf('\n');
    }

    return events;
  }

  /** Flush any buffered trailing event when the stream ends without a final blank line. */
  finish(): SseEvent[] {
    const out: SseEvent[] = [];
    if (this.buffer.length > 0) {
      out.push(...this.feed('\n'));
    }
    const finalEvent = this.flushEvent();
    if (finalEvent) {
      out.push(finalEvent);
    }
    return out;
  }

  private flushEvent(): SseEvent | null {
    if (this.dataLines.length === 0) {
      this.eventName = 'message';
      return null;
    }
    const evt: SseEvent = {
      event: this.eventName || 'message',
      data: this.dataLines.join('\n'),
      ...(this.lastEventId !== undefined ? { id: this.lastEventId } : {}),
      ...(this.retryMs !== undefined ? { retry: this.retryMs } : {}),
    };
    this.eventName = 'message';
    this.dataLines = [];
    return evt;
  }
}

export function parseSseJson<T = unknown>(evt: SseEvent): T | null {
  const trimmed = evt.data.trim();
  if (!trimmed || trimmed === '[DONE]') {
    return null;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

export interface OpenSseOptions {
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  onOpen?: () => void;
  onEvent: (event: SseEvent) => void;
  onError?: (err: Error, statusCode?: number) => void;
}

/**
 * Connect to an SSE endpoint using `fetch` + `ReadableStream` so Authorization headers
 * work seamlessly across dev proxy or cross-origin CORS configurations.
 */
export async function consumeSseStream(
  url: string,
  options: OpenSseOptions,
): Promise<{ status: number; contentType: string }> {
  const fetcher = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const resp = await fetcher(url, {
    method: 'GET',
    headers: {
      Accept: 'text/event-stream',
      'Cache-Control': 'no-cache',
      ...options.headers,
    },
    signal: options.signal,
  });

  const contentType = resp.headers.get('content-type') || '';
  if (!resp.ok) {
    const err = new Error(`SSE stream HTTP ${resp.status} for ${url}`);
    options.onError?.(err, resp.status);
    return { status: resp.status, contentType };
  }

  if (!contentType.toLowerCase().includes('text/event-stream')) {
    return { status: resp.status, contentType };
  }

  options.onOpen?.();

  if (!resp.body) {
    return { status: resp.status, contentType };
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  const parser = new SseStreamParser();

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        const text = decoder.decode(value, { stream: true });
        for (const evt of parser.feed(text)) {
          options.onEvent(evt);
        }
      }
    }
    const tail = decoder.decode();
    if (tail) {
      for (const evt of parser.feed(tail)) {
        options.onEvent(evt);
      }
    }
    for (const evt of parser.finish()) {
      options.onEvent(evt);
    }
  } finally {
    reader.releaseLock();
  }

  return { status: resp.status, contentType };
}
