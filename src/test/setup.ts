import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Lightweight ResizeObserver, DOMMatrix & element dimension mocks required by @xyflow/react in jsdom
class MockResizeObserver {
  private callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }
  observe(target: Element) {
    this.callback(
      [
        {
          target,
          contentRect: {
            x: 0,
            y: 0,
            width: 1024,
            height: 600,
            top: 0,
            left: 0,
            bottom: 600,
            right: 1024,
            toJSON: () => ({}),
          },
          borderBoxSize: [],
          contentBoxSize: [],
          devicePixelContentBoxSize: [],
        },
      ],
      this as unknown as ResizeObserver,
    );
  }
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
}

if (typeof globalThis.DOMMatrixReadOnly === 'undefined') {
  globalThis.DOMMatrixReadOnly = class DOMMatrixReadOnly {
    m22 = 1;
    constructor(_init?: string | number[]) {}
  } as unknown as typeof DOMMatrixReadOnly;
}

Object.defineProperties(HTMLElement.prototype, {
  offsetHeight: {
    configurable: true,
    get() {
      return Number.parseFloat(this.style?.height) || 600;
    },
  },
  offsetWidth: {
    configurable: true,
    get() {
      return Number.parseFloat(this.style?.width) || 1024;
    },
  },
});

if (typeof SVGElement !== 'undefined' && !('getBBox' in SVGElement.prototype)) {
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 100, height: 100 }),
  });
}

// Standard in-memory Web Storage polyfill for Node v26+ where --localstorage-file is unset
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

if (typeof window !== 'undefined' && (!window.localStorage || typeof window.localStorage.getItem !== 'function')) {
  const memStorage = createMemoryStorage();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: memStorage,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: memStorage,
  });
}

afterEach(() => {
  cleanup();
  window.localStorage?.clear?.();
  delete document.documentElement.dataset.theme;
  document.documentElement.classList.remove('dark', 'light');
  document.documentElement.lang = 'en-US';
});
