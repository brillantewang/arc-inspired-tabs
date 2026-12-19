// Chrome adapter: turns Chrome events into core inputs, one at a time, and carries out the core's actions.
// All decisions live in core.ts.

import { type Action, type Input, type Snapshot, type WindowState, afterApplying, decide, emptyState } from "./core";

// --- one event at a time ---

let queue: Promise<void> = Promise.resolve();

function enqueue(job: () => Promise<void>): void {
  queue = queue.then(job).catch((err) => console.error("[arc-inspired-tabs]", err));
}

function handle(windowId: number, input: Input): void {
  enqueue(() => run(windowId, input));
}

const BUSY_RETRY_MS = 200;
const BUSY_GIVE_UP_MS = 10_000;

// Chrome refuses tab edits while the user drags a tab. The remaining actions were decided from a pre-drag
// snapshot, so drop them and re-run the whole job (fresh state, fresh snapshot, decide) until the drag ends.
async function run(windowId: number, input: Input): Promise<void> {
  const start = Date.now();
  for (;;) {
    const prev = await loadState(windowId);
    const snapshot = await takeSnapshot(windowId);
    const decision = decide(snapshot, prev, input, Date.now());
    const applied: Action[] = [];
    let busy = false;
    for (const action of decision.actions) {
      try {
        await apply(action);
        applied.push(action);
      } catch (err) {
        if (isBusy(err)) {
          busy = true;
          break;
        }
        console.warn("[arc-inspired-tabs] action failed", action, err);
      }
    }
    // Saved after applying: the queue already holds back the events our actions cause until this job ends.
    await saveState(windowId, afterApplying(prev, decision, applied, busy, Date.now()));
    if (!busy) return;
    if (Date.now() - start >= BUSY_GIVE_UP_MS) {
      console.warn("[arc-inspired-tabs] gave up waiting for Chrome", input);
      return;
    }
    await new Promise((r) => setTimeout(r, BUSY_RETRY_MS));
  }
}

function isBusy(err: unknown): boolean {
  return err instanceof Error && err.message.includes("cannot be edited right now");
}

// --- state ---

const stateKey = (windowId: number) => `window:${windowId}`;

async function loadState(windowId: number): Promise<WindowState> {
  const key = stateKey(windowId);
  const stored = await chrome.storage.session.get(key);
  return (stored[key] as WindowState | undefined) ?? emptyState();
}

async function saveState(windowId: number, state: WindowState): Promise<void> {
  await chrome.storage.session.set({ [stateKey(windowId)]: state });
}

// --- snapshot ---

async function takeSnapshot(windowId: number): Promise<Snapshot> {
  const [tabs, groups] = await Promise.all([chrome.tabs.query({ windowId }), chrome.tabGroups.query({ windowId })]);
  return {
    tabs: tabs.flatMap((t) =>
      t.id === undefined
        ? []
        : [
            {
              id: t.id,
              index: t.index,
              pinned: t.pinned,
              groupId: t.groupId,
              active: t.active,
              url: t.url,
              pendingUrl: t.pendingUrl,
            },
          ],
    ),
    groups: groups.map((g) => ({ id: g.id, collapsed: g.collapsed })),
  };
}

// --- actions ---

async function apply(action: Action): Promise<void> {
  switch (action.type) {
    case "activateTab":
      await chrome.tabs.update(action.tabId, { active: true });
      break;
    case "setCollapsed":
      await chrome.tabGroups.update(action.groupId, { collapsed: action.collapsed });
      break;
    case "addTabToGroup":
      await chrome.tabs.move(action.tabId, { index: action.index });
      await chrome.tabs.group({ groupId: action.groupId, tabIds: [action.tabId] });
      break;
    case "moveTabToEnd":
      await chrome.tabs.move(action.tabId, { index: -1 });
      break;
  }
}

// --- listeners (registered synchronously at top level) ---

chrome.commands.onCommand.addListener(async (command, tab) => {
  const windowId = tab?.windowId ?? (await chrome.windows.getLastFocused()).id;
  if (windowId !== undefined) handle(windowId, { type: "command", command });
});

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  handle(windowId, { type: "tabActivated", tabId });
});

chrome.tabs.onCreated.addListener((tab) => {
  if (tab.id !== undefined) handle(tab.windowId, { type: "tabCreated", tabId: tab.id });
});

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  const groupChanged = change.groupId !== undefined;
  if (groupChanged || change.url !== undefined) handle(tab.windowId, { type: "tabUpdated", tabId, groupChanged });
  // Unpinning the last favorite leaves its index unchanged (no onMoved), but it's now a stray that may sit above the groups.
  if (change.pinned !== undefined) handle(tab.windowId, { type: "tabsMoved" });
});

chrome.tabs.onRemoved.addListener((tabId, { windowId, isWindowClosing }) => {
  if (!isWindowClosing) handle(windowId, { type: "tabRemoved", tabId });
});

chrome.tabs.onDetached.addListener((tabId, { oldWindowId }) => {
  handle(oldWindowId, { type: "tabRemoved", tabId });
});

chrome.tabs.onAttached.addListener((tabId, { newWindowId }) => {
  handle(newWindowId, { type: "tabAttached", tabId });
});

// onReplaced has no windowId; look it up from the new tab when the job's turn comes.
chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
  enqueue(async () => {
    const { windowId } = await chrome.tabs.get(addedTabId);
    await run(windowId, { type: "tabReplaced", addedTabId, removedTabId });
  });
});

chrome.tabs.onMoved.addListener((_tabId, { windowId }) => {
  handle(windowId, { type: "tabsMoved" });
});

chrome.tabGroups.onMoved.addListener((group) => {
  handle(group.windowId, { type: "tabsMoved" });
});

chrome.tabGroups.onUpdated.addListener((group) => {
  handle(group.windowId, { type: "groupUpdated", groupId: group.id, collapsed: group.collapsed });
});

chrome.tabGroups.onRemoved.addListener((group) => {
  handle(group.windowId, { type: "groupRemoved", groupId: group.id });
});

chrome.windows.onRemoved.addListener((windowId) => {
  enqueue(() => chrome.storage.session.remove(stateKey(windowId)));
});
