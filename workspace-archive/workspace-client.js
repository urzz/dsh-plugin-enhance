import React from 'react';

const h = React.createElement;
const NS = 'dsh-plugin-enhance.workspace';
// Native dialog behavior supplies modal focus, background inertness, and Escape.
// Archive-only styles stay in the JS bundle; the client has no CSS loader.
const archiveStyles = `
.enhance-archive-modal {
  box-sizing: border-box; width: min(560px, calc(100vw - 32px));
  max-height: calc(100dvh - 2 * max(16px, var(--dsh-frame-overlay-top, 16px)));
  margin: auto; padding: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2); box-shadow: var(--dsw-elevation-prominent);
  font: inherit; font-size: 14px; line-height: 20px; color: var(--dsw-alias-label-primary); overflow: hidden; overflow-wrap: anywhere;
}
.enhance-archive-modal[open] { display: flex; flex-direction: column; }
.enhance-archive-modal::backdrop { background: var(--dsw-alias-bg-mask-1); backdrop-filter: var(--dsw-mask-blur); }
.enhance-archive-header, .enhance-archive-toolbar, .enhance-archive-footer { display: flex; justify-content: space-between; gap: 8px 16px; flex-shrink: 0; }
.enhance-archive-header { align-items: flex-start; padding: 20px 20px 12px; }
.enhance-archive-heading { min-width: 0; }
.enhance-archive-header h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; }
.enhance-archive-workspace { margin: 4px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.enhance-archive-description { flex-shrink: 0; margin: 0; padding: 0 20px 16px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.enhance-archive-toolbar { align-items: center; flex-wrap: wrap; margin: 0 20px; padding: 12px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.enhance-archive-content { min-height: 0; max-height: 360px; overflow-y: auto; overscroll-behavior: contain; padding: 0 12px 12px; }
.enhance-archive-list { margin: 0; padding: 0; list-style: none; }
.enhance-archive-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 4px 12px; padding: 10px 8px; min-width: 0; border-radius: var(--dsw-radius-sm); }
.enhance-archive-row[data-selected] { background: var(--dsw-alias-interactive-bg-hover); }
.enhance-archive-checkbox { display: flex; align-items: flex-start; gap: 10px; min-width: 0; cursor: pointer; }
.enhance-archive-checkbox input { flex: none; width: 16px; height: 16px; margin: 2px 0; accent-color: var(--dsw-alias-brand-primary); cursor: inherit; }
.enhance-archive-checkbox span { min-width: 0; }
.enhance-archive-row[data-disabled] .enhance-archive-checkbox { cursor: default; color: var(--dsw-alias-label-secondary); }
.enhance-archive-meta { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.enhance-archive-status { border-radius: var(--dsw-radius-sm); padding: 1px 6px; background: var(--dsw-alias-bg-layer-1); white-space: nowrap; }
.enhance-archive-success { color: var(--dsw-alias-state-success-primary); }
.enhance-archive-error { color: var(--dsw-alias-state-error-primary); }
.enhance-archive-error-message { grid-column: 1 / -1; margin: 0 0 0 26px; white-space: pre-wrap; }
.enhance-archive-empty { margin: 0; padding: 24px 8px; font-size: 13px; line-height: 20px; text-align: center; }
.enhance-archive-empty:not(.enhance-archive-error) { color: var(--dsw-alias-label-secondary); }
.enhance-archive-history { border-top: 1px solid var(--dsw-alias-border-l1); margin: 8px 8px 0; padding-top: 8px; }
.enhance-archive-history summary { padding: 6px 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.enhance-archive-history .enhance-archive-row { padding-inline: 0; }
.enhance-archive-footer { align-items: center; flex-wrap: wrap; padding: 16px 20px; border-top: 1px solid var(--dsw-alias-border-l1); }
.enhance-archive-actions { display: flex; gap: 8px; margin-left: auto; }
.enhance-archive-button { padding: 6px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: transparent; color: inherit; font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }
.enhance-archive-button:disabled { opacity: .5; cursor: default; }
.enhance-archive-button:focus-visible, .enhance-archive-checkbox input:focus-visible, .enhance-archive-history summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.enhance-archive-primary { border-color: transparent; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.enhance-archive-close { display: grid; place-items: center; flex: none; width: 28px; height: 28px; padding: 0; border: 0; }
@media (hover: hover) { .enhance-archive-button:hover:not(:disabled), .enhance-archive-row:not([data-disabled]):hover { background: var(--dsw-alias-interactive-bg-hover); } .enhance-archive-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); } }
.enhance-archive-retry { margin: 0 8px 8px; }
@media (max-height: 560px) {
  .enhance-archive-modal { overflow-y: auto; }
  .enhance-archive-content { flex-shrink: 0; max-height: none; overflow: visible; }
}
`;
const messages = {
  en: { title: 'Archive sessions in bulk', description: 'Select sessions to archive. Running work will continue; active sessions are skipped.', all: 'Select all selectable sessions', available: 'Available', selected: 'Selected', archive: 'Archive selected', close: 'Close', pending: 'Archiving…', success: 'Archived', archived: 'Already archived', history: 'Already archived', allArchived: 'All sessions in this workspace are archived.', failed: 'Failed', removed: 'Session is no longer in this workspace.', denied: 'Archive permission is unavailable.', deniedShort: 'No permission', running: 'Session is running. Try again after its work finishes.', runningShort: 'Running', unavailable: 'Session status is unavailable.', unavailableShort: 'Unavailable', empty: 'No sessions in this workspace.', retry: 'Select failed sessions', missing: 'Workspace is no longer available.' },
  zh: { title: '批量归档会话', description: '选择要归档的会话。运行中的会话将跳过，工作会继续运行。', all: '全选可选会话', available: '可归档', selected: '已选择', archive: '归档所选会话', close: '关闭', pending: '正在归档…', success: '已归档', archived: '已经归档', history: '已归档', allArchived: '此工作区的会话均已归档。', failed: '失败', removed: '会话已不属于此工作区。', denied: '当前没有归档权限。', deniedShort: '无权限', running: '会话正在运行，请等待工作结束后重试。', runningShort: '运行中', unavailable: '会话状态暂不可用。', unavailableShort: '状态不可用', empty: '此工作区没有会话。', retry: '选择失败会话', missing: '工作区已不存在。' },
};

export function registerWorkspaceArchive(ctx) {
  let alive = true;
  let state = { request: null, selected: [], results: {}, busy: false };
  const listeners = new Set();
  const permissions = new Set();
  const accessDisposers = new Map();
  const update = patch => { if (alive) { state = { ...state, ...patch }; for (const listener of listeners) listener(); } };
  const source = { getSnapshot: () => state, subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); } };
  const t = ctx.locale.bind(NS);
  const workspace = id => ctx.workspaces.list.getSnapshot().items.find(row => row.workspaceId === id);
  const session = id => ctx.sessions.list.getSnapshot().byId[id];
  const archived = id => ctx.workspaces.list.getSnapshot().archivedSessionIds.includes(id);
  const eligible = id => workspace(state.request?.workspaceId)?.sessionIds.includes(id) && !archived(id) && state.results[id]?.status !== 'success' && permissions.has(id) && session(id) && !session(id).running;
  const close = () => { if (!state.busy) update({ request: null, selected: [], results: {} }); };

  // Use the Session UI owner's access facade; the native Remote still authorizes every call.
  const syncPermissions = () => {
    const ids = new Set(ctx.workspaces.list.getSnapshot().items.flatMap(row => row.sessionIds));
    for (const [id, dispose] of accessDisposers) {
      if (!ids.has(id)) { accessDisposers.delete(id); dispose(); }
    }
    for (const id of ids) {
      if (accessDisposers.has(id)) continue;
      accessDisposers.set(id, ctx.uiSession.whenAccess(id, 'workspace/archiveSession', () => {
        permissions.add(id); update({});
        return () => { permissions.delete(id); update({}); };
      }));
    }
  };

  async function archive() {
    if (!alive || state.busy || !state.request) return;
    const ids = [...state.selected];
    if (!ids.length) return;
    const workspaceId = state.request.workspaceId;
    update({ busy: true, selected: [] });
    for (const id of ids) {
      if (!alive) break;
      let result;
      if (!workspace(workspaceId)?.sessionIds.includes(id)) result = { status: 'failed', message: t('removed') };
      else if (archived(id)) result = { status: 'archived' };
      else if (!permissions.has(id)) result = { status: 'failed', message: t('denied') };
      else if (!session(id)) result = { status: 'failed', message: t('unavailable') };
      else if (session(id).running) result = { status: 'failed', message: t('running') };
      else {
        update({ results: { ...state.results, [id]: { status: 'pending' } } });
        try {
          // Never pass stopActivity: newer Hosts also reject active jobs, subagents and schedules.
          await ctx.workspaces.archiveSession(id);
          result = { status: 'success' };
        } catch (error) {
          result = { status: 'failed', message: error instanceof Error ? error.message : String(error) };
        }
      }
      update({ results: { ...state.results, [id]: result } });
    }
    update({ busy: false });
  }

  function Overlay() {
    const current = React.useSyncExternalStore(source.subscribe, source.getSnapshot);
    const list = React.useSyncExternalStore(fn => ctx.workspaces.list.subscribe(fn), () => ctx.workspaces.list.getSnapshot());
    const sessions = React.useSyncExternalStore(fn => ctx.sessions.list.subscribe(fn), () => ctx.sessions.list.getSnapshot());
    React.useSyncExternalStore(fn => ctx.locale.subscribe(fn), () => ctx.locale.getSnapshot());
    const dialog = React.useRef(null);
    React.useEffect(() => {
      if (!current.request) return;
      const element = dialog.current;
      element.showModal();
      return () => element.close();
    }, [current.request]);
    if (!current.request) return null;
    const row = list.items.find(item => item.workspaceId === current.request.workspaceId);
    const ids = [...new Set([...(row?.sessionIds ?? []), ...Object.keys(current.results)])];
    const available = ids.filter(eligible);
    const selected = current.selected.filter(id => available.includes(id));
    // Keep this batch's outcomes visible; only pre-existing archived sessions are folded away.
    const history = ids.filter(id => list.archivedSessionIds.includes(id) && !current.results[id]);
    const active = ids.filter(id => !history.includes(id));
    const partial = selected.length > 0 && selected.length < available.length;
    const toggle = (id, checked) => { if (!state.busy) update({ selected: checked ? [...new Set([...state.selected, id])] : state.selected.filter(value => value !== id) }); };
    const checkbox = (label, checked, disabled, onChange, inputProps = {}) => h('label', { className: 'enhance-archive-checkbox' }, h('input', { type: 'checkbox', 'aria-label': label, checked, disabled, ...inputProps, onChange: event => onChange(event.target.checked) }), h('span', null, label));
    const button = (label, props = {}) => h('button', { type: 'button', ...props, className: `enhance-archive-button ${props.className ?? ''}` }, label);
    const renderRow = (id, historical = false) => {
      const result = current.results[id];
      const status = result?.status === 'success' ? 'success' : list.archivedSessionIds.includes(id) ? 'archived' : result?.status;
      const reason = !sessions.byId[id] ? 'unavailable' : sessions.byId[id].running ? 'running' : !permissions.has(id) ? 'denied' : null;
      const disabled = current.busy || !eligible(id);
      return h('li', { key: id, className: 'enhance-archive-row', 'data-selected': selected.includes(id) ? '' : undefined, 'data-disabled': disabled ? '' : undefined },
        checkbox(sessions.byId[id]?.displayTitle ?? id, selected.includes(id), disabled, checked => toggle(id, checked)),
        !historical && (status
          ? h('span', { className: `enhance-archive-meta enhance-archive-status${status === 'failed' ? ' enhance-archive-error' : status === 'success' ? ' enhance-archive-success' : ''}`, role: 'status' }, t(status))
          : reason && h('span', { className: 'enhance-archive-meta enhance-archive-status', title: t(reason) }, t(`${reason}Short`))),
        status === 'failed' && h('p', { className: 'enhance-archive-meta enhance-archive-error enhance-archive-error-message', role: 'alert' }, result.message));
    };
    return h('dialog', { ref: dialog, className: 'enhance-archive-modal', 'aria-labelledby': 'enhance-archive-title', 'aria-describedby': 'enhance-archive-description', 'aria-busy': current.busy, onCancel: event => { event.preventDefault(); close(); } },
      h('style', null, archiveStyles),
      h('header', { className: 'enhance-archive-header' },
        h('div', { className: 'enhance-archive-heading' }, h('h2', { id: 'enhance-archive-title' }, t('title')), h('p', { className: 'enhance-archive-workspace', title: current.request.displayTitle }, current.request.displayTitle)),
        button(h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', 'aria-hidden': true }, h('path', { d: 'M4 4l8 8M12 4l-8 8' })), { className: 'enhance-archive-close', 'aria-label': t('close'), disabled: current.busy, onClick: close })),
      h('p', { id: 'enhance-archive-description', className: 'enhance-archive-description' }, t('description')),
      h('div', { className: 'enhance-archive-toolbar' },
        checkbox(t('all'), available.length > 0 && selected.length === available.length, current.busy || !available.length, checked => { if (!state.busy) update({ selected: checked ? available : [] }); }, { ref: element => { if (element) element.indeterminate = partial; }, 'aria-checked': partial ? 'mixed' : selected.length > 0 }),
        h('p', { className: 'enhance-archive-meta' }, `${t('available')}: ${available.length}`)),
      h('div', { className: 'enhance-archive-content' },
        !row && h('p', { role: 'alert', className: 'enhance-archive-empty enhance-archive-error' }, t('missing')),
        Object.values(current.results).some(result => result.status === 'failed') && button(t('retry'), { className: 'enhance-archive-retry', disabled: current.busy || !available.some(id => current.results[id]?.status === 'failed'), onClick: () => { if (!state.busy) update({ selected: available.filter(id => state.results[id]?.status === 'failed') }); } }),
        row && !ids.length && h('p', { className: 'enhance-archive-empty' }, t('empty')),
        row && ids.length > 0 && !active.length && h('p', { className: 'enhance-archive-empty' }, t('allArchived')),
        h('ul', { className: 'enhance-archive-list' }, active.map(id => renderRow(id))),
        history.length > 0 && h('details', { className: 'enhance-archive-history' },
          h('summary', null, `${t('history')} (${history.length})`),
          h('ul', { className: 'enhance-archive-list' }, history.map(id => renderRow(id, true))))),
      h('footer', { className: 'enhance-archive-footer' },
        h('p', { className: 'enhance-archive-meta', role: 'status', 'aria-live': 'polite' }, `${t('selected')}: ${selected.length}`),
        h('div', { className: 'enhance-archive-actions' }, button(t('close'), { disabled: current.busy, onClick: close }), button(t(current.busy ? 'pending' : 'archive'), { className: 'enhance-archive-primary', disabled: current.busy || !selected.length, onClick: archive }))));
  }
  ctx.effect(() => ctx.locale.register(NS, messages));
  ctx.effect(() => {
    syncPermissions();
    const unsubscribe = ctx.workspaces.list.subscribe(syncPermissions);
    return () => { alive = false; unsubscribe(); for (const dispose of accessDisposers.values()) dispose(); accessDisposers.clear(); listeners.clear(); };
  });
  ctx.effect(() => ctx.contextMenus.register({ id: 'enhance.workspace.archive', target: 'workspace', order: 200,
    observe: () => [ctx.workspaces.list, source, ctx.locale],
    resolve: ({ workspaceId, displayTitle }) => workspace(workspaceId)?.sessionIds.some(id => !archived(id) && permissions.has(id)) ? [{ id: 'archive-batch', label: t('title'), icon: { key: 'workspace.archive' }, run: () => {
      if (alive && !state.busy && workspace(workspaceId)) update({ request: { workspaceId, displayTitle }, selected: [], results: {} });
    } }] : [],
  }));
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'enhance.workspace.archive' }, Overlay));
}
