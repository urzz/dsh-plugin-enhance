// rc.2 公开接口的编译期契约；运行行为由 Node 回归测试覆盖。
import type { PluginManager, UpdateBundleOptions, PluginInstallRequestId } from '@deepseek-ai/dsh-plugin-manager';
import type { UiSession } from '@deepseek-ai/dsh-client-ui-session/client';
import type { WorkspaceController } from '@deepseek-ai/dsh-api-workspace-controller/client';
import type { SessionId } from '@deepseek-ai/dsh-session';
import type { ToolsService } from '@deepseek-ai/dsh-tools';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { PluginEnhance } from '../index.js';
import { TYPERT_REMOTE } from '../typert.remote-client.js';

declare const manager: PluginManager;
declare const uiSession: UiSession;
declare const workspaces: WorkspaceController;
declare const sessionId: SessionId;
declare const tools: ToolsService;

const options = { spec: `git+https://github.com/example/plugin#${'a'.repeat(40)}`, requestId: 'fixture' as PluginInstallRequestId } satisfies UpdateBundleOptions;
void manager.updateBundle('example', '2.0.0', options);
void manager.listVersions('example');
uiSession.whenAccess(sessionId, 'workspace/archiveSession', () => () => {});
void workspaces.archiveSession(sessionId);
tools.register(defineTool({
  name: 'contract_fixture', description: '编译期契约', parameters: {},
  output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
  execute: async () => 'ok',
}));
const service: { check(): Promise<unknown>; status(): unknown } = null as unknown as PluginEnhance;
void service;
void TYPERT_REMOTE.methods['pluginEnhance/status'].input();
