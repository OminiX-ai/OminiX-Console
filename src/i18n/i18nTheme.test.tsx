import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OminiXApiClient } from '../api/client';
import { ConsoleShell } from '../App';
import {
  ConsoleProvider,
  EMPTY_LIVE_DATA_PLANE,
  EMPTY_LIVE_MANIFEST,
  EMPTY_LIVE_ROUTER_METRICS,
  EMPTY_LIVE_TELEMETRY,
  EMPTY_LIVE_TOPOLOGY,
} from '../context/ConsoleContext';
import { enUS } from './enUS';
import { zhCN } from './zhCN';
import { I18nProvider, LOCALE_STORAGE_KEY, THEME_STORAGE_KEY } from './index';

describe('Bilingual i18n (zh-CN / en-US) & Contemporary Light Mode', () => {
  it('maintains 100% translation key parity between enUS and zhCN with zero empty strings', () => {
    const enKeys = Object.keys(enUS).sort();
    const zhKeys = Object.keys(zhCN).sort();
    expect(zhKeys).toEqual(enKeys);
    for (const k of enKeys) {
      expect(enUS[k as keyof typeof enUS].trim().length).toBeGreaterThan(0);
      expect(zhCN[k as keyof typeof zhCN].trim().length).toBeGreaterThan(0);
    }
  });

  it('switches locale to zh-CN across shell and all 5 views and persists to localStorage', async () => {
    const user = userEvent.setup();

    render(
      <I18nProvider initialLocale="en" initialTheme="dark">
        <ConsoleProvider initialMode="demo" disableTick>
          <ConsoleShell initialTab="topology" />
        </ConsoleProvider>
      </I18nProvider>,
    );

    // Starts in English
    expect(screen.getByRole('button', { name: /^Topology$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Fit View/i })).toBeInTheDocument();

    // Switch to Simplified Chinese via top bar toggle
    await user.click(screen.getByRole('button', { name: '中文' }));
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('zh');
    expect(document.documentElement.lang).toBe('zh-CN');

    // Top bar nav tabs + Live/Demo toggle localized
    expect(screen.getByRole('button', { name: '拓扑视图' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '模型驻留' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'KDN 缓存' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '可观测遥测' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /AI 自动运维/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '实时模式' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '演示模式' })).toBeInTheDocument();

    // View 1: Topology Canvas Dock + Slide-Over Node Inspector
    expect(screen.getByRole('button', { name: '自适应视图' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重置布局' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '节点列表' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '缩略图' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /查看节点 ms004 详情/ }));
    const drawer = screen.getByLabelText('节点详情抽屉');
    expect(within(drawer).getByText('硬件指纹')).toBeInTheDocument();
    expect(within(drawer).getByText('内存水位（统一内存）')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: '隔离节点' })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: '排空' })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: '下线' })).toBeInTheDocument();

    // View 2: Models Residency
    await user.click(screen.getByRole('button', { name: '模型驻留' }));
    expect(screen.getByRole('button', { name: '加载模型' })).toBeInTheDocument();
    expect(screen.getByText('模型驻留')).toBeInTheDocument();
    expect(screen.getByText('驻留状态')).toBeInTheDocument();

    // View 3: KDN 4-Tier Waterfall
    await user.click(screen.getByRole('button', { name: 'KDN 缓存' }));
    expect(screen.getByText(/四级 KDN 缓存瀑布/)).toBeInTheDocument();
    expect(screen.getByText('L1 显存 / 统一内存')).toBeInTheDocument();
    expect(screen.getByText('L1.5 主机内存')).toBeInTheDocument();
    expect(screen.getByText('L2 本地 NVMe')).toBeInTheDocument();
    expect(screen.getByText('L3 广域回源')).toBeInTheDocument();

    // View 4: Telemetry & OASP
    await user.click(screen.getByRole('button', { name: '可观测遥测' }));
    expect(screen.getByRole('img', { name: 'TTFT / ITL 推理延迟' })).toBeInTheDocument();
    expect(screen.getByText('OASP 会话与任务追踪器')).toBeInTheDocument();

    // View 5: AIOps Command Center
    await user.click(screen.getByRole('button', { name: /AI 自动运维/ }));
    expect(screen.getByRole('tab', { name: /故障与审批/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /运维工具目录/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /审计日志/ })).toBeInTheDocument();
    expect(screen.getByText('octos 自主运维助手')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '执行一轮巡检' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '批准' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: '驳回' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('发现').length).toBeGreaterThan(0);
    expect(screen.getAllByText('复盘').length).toBeGreaterThan(0);

    // Metrics modal localized
    await user.click(screen.getByRole('button', { name: 'Prometheus 指标' }));
    const metricsDialog = await screen.findByRole('dialog', { name: 'Prometheus 指标暴露' });
    expect(within(metricsDialog).getByRole('button', { name: '刷新' })).toBeInTheDocument();
    await user.click(within(metricsDialog).getByRole('button', { name: '关闭指标查看器' }));

    // Toggle back to English and verify persistence updates
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en-US');
    expect(screen.getByRole('button', { name: /^Topology$/i })).toBeInTheDocument();
  });

  it('toggles Light Mode cleanly, sets dataset.theme="light", persists to localStorage, and updates React Flow theme', async () => {
    const user = userEvent.setup();

    const { container } = render(
      <I18nProvider initialLocale="en" initialTheme="dark">
        <ConsoleProvider initialMode="demo" disableTick>
          <ConsoleShell initialTab="topology" />
        </ConsoleProvider>
      </I18nProvider>,
    );

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(container.querySelector('.react-flow.dark')).toBeTruthy();

    // Switch to Light Mode
    await user.click(screen.getByRole('button', { name: /Switch to Light Mode/i }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(container.querySelector('.react-flow.light')).toBeTruthy();

    // Switch back to Dark Mode
    await user.click(screen.getByRole('button', { name: /Switch to Dark Mode/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(container.querySelector('.react-flow.dark')).toBeTruthy();
  });

  it('restores persisted zh-CN locale and light theme from localStorage on fresh mount', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'zh');
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');

    render(
      <I18nProvider>
        <ConsoleProvider initialMode="demo" disableTick>
          <ConsoleShell initialTab="topology" />
        </ConsoleProvider>
      </I18nProvider>,
    );

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(screen.getByRole('button', { name: '拓扑视图' })).toBeInTheDocument();
  });

  it('preserves 100% honest empty/zero states in Live Mode under zh-CN and Light Mode', async () => {
    const user = userEvent.setup();
    const emptyLiveClient = {
      getBaseUrl: () => 'http://127.0.0.1:8000',
      getOpsVersion: vi.fn(async () => EMPTY_LIVE_MANIFEST),
      getTopology: vi.fn(async () => EMPTY_LIVE_TOPOLOGY),
      getOpsModels: vi.fn(async () => ({
        api_version: 'v1',
        models: [],
        kdn: {
          replicas: [],
          metrics: EMPTY_LIVE_ROUTER_METRICS,
          data_plane: EMPTY_LIVE_DATA_PLANE,
        },
      })),
      getTelemetry: vi.fn(async () => ({ ...EMPTY_LIVE_TELEMETRY, ts_ms: Date.now() })),
      getIncidents: vi.fn(async () => []),
      getApprovals: vi.fn(async () => []),
      getAudit: vi.fn(async () => []),
      getTools: vi.fn(async () => []),
      subscribeStream: vi.fn((_path: string, cbs: { onStateChange?: (s: string) => void }) => {
        cbs.onStateChange?.('connected_sse');
        return { close: vi.fn() };
      }),
    } as unknown as OminiXApiClient;

    render(
      <I18nProvider initialLocale="zh" initialTheme="light">
        <ConsoleProvider initialMode="live" apiClient={emptyLiveClient} disableTick>
          <ConsoleShell initialTab="topology" />
        </ConsoleProvider>
      </I18nProvider>,
    );

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(await screen.findByText(/SSE · 已连接/)).toBeInTheDocument();
    expect(screen.getByText('L3 对象缓存：未配置')).toBeInTheDocument();
    expect(screen.getByText('暂无已注册集群节点')).toBeInTheDocument();
    expect(screen.queryByText(/bms-910b2-01/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'KDN 缓存' }));
    expect(screen.getByText('0 Mbps（空闲）')).toBeInTheDocument();
    expect(screen.getByText('暂无上报的 KV 目录副本。')).toBeInTheDocument();
  });
});
