// Pure decision core: snapshot + stored state + input -> actions + new state.
// No chrome.* here; the adapter in background.ts feeds it and carries out the actions.

export const NO_GROUP = -1;
export const EXPECTED_CHANGE_TTL_MS = 2000;
export const RECENTLY_CREATED_MS = 2000;

export interface TabInfo {
  id: number;
  index: number;
  pinned: boolean;
  groupId: number; // NO_GROUP when ungrouped
  active: boolean;
  url?: string;
  pendingUrl?: string;
}

export interface GroupInfo {
  id: number;
  collapsed: boolean;
}

export interface Snapshot {
  tabs: TabInfo[];
  groups: GroupInfo[];
}

export interface ExpectedChange {
  groupId: number;
  collapsed: boolean;
  at: number;
}

// Per-window state. Record keys are ids; they come back as strings from storage, which JS indexing handles.
export interface WindowState {
  currentGroupId: number | null;
  lastUsedTab: Record<number, number>; // groupId -> tabId
  collapsed: Record<number, boolean>; // groupId -> last known collapsed
  expected: ExpectedChange[];
  recentlyCreated: Record<number, number>; // tabId -> created at
}

export type Input =
  | { type: "command"; command: string }
  | { type: "tabActivated"; tabId: number }
  | { type: "tabCreated"; tabId: number }
  // A tab moved in from another window. Not a new tab, so it never goes into the current group as a blank new tab.
  | { type: "tabAttached"; tabId: number }
  // Chrome swapped a tab for another (e.g. prerendering); the new tab takes the old one's place.
  | { type: "tabReplaced"; addedTabId: number; removedTabId: number }
  // The tab's URL or group changed.
  | { type: "tabUpdated"; tabId: number; groupChanged: boolean }
  | { type: "tabRemoved"; tabId: number }
  | { type: "tabsMoved" }
  | { type: "groupUpdated"; groupId: number; collapsed: boolean }
  | { type: "groupRemoved"; groupId: number };

export type Action =
  | { type: "activateTab"; tabId: number }
  | { type: "setCollapsed"; groupId: number; collapsed: boolean }
  // Move the tab to `index` (computed so it lands right after the group's last tab), then add it to the group.
  | { type: "addTabToGroup"; tabId: number; groupId: number; index: number }
  | { type: "moveTabToEnd"; tabId: number };

// `state` holds no expected-change records for `actions`: afterApplying adds them for the actions Chrome accepted.
export interface Decision {
  actions: Action[];
  state: WindowState;
}

export function emptyState(): WindowState {
  return { currentGroupId: null, lastUsedTab: {}, collapsed: {}, expected: [], recentlyCreated: {} };
}

/** Open groups sorted by their first tab's index (top to bottom). */
export function groupOrder(snapshot: Snapshot): number[] {
  const first = new Map<number, number>();
  for (const t of snapshot.tabs) {
    if (t.groupId === NO_GROUP) continue;
    const prev = first.get(t.groupId);
    if (prev === undefined || t.index < prev) first.set(t.groupId, t.index);
  }
  return [...first.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
}

export function decide(snapshot: Snapshot, prev: WindowState, input: Input, now: number): Decision {
  const ctx = new Ctx(snapshot, prev, now);
  ctx.handle(input);
  return { actions: ctx.actions, state: ctx.state };
}

/**
 * The state to save once the adapter has carried out a decision. `applied` lists the actions Chrome accepted.
 * `interrupted` means Chrome reported busy (mid-drag) and the remaining actions were dropped: the job re-runs
 * from the returned state, so the decision's own state changes are discarded.
 * Each group the decision tried to collapse or expand gets an expected-change record only if Chrome accepted it.
 * Records are stamped `now` (after applying), so their expiry counts from when Chrome got the change.
 */
export function afterApplying(
  prev: WindowState,
  decision: Decision,
  applied: Action[],
  interrupted: boolean,
  now: number,
): WindowState {
  const state = structuredClone(interrupted ? prev : decision.state);
  const tried = interrupted ? applied : decision.actions;
  const replaced = new Set(tried.flatMap((a) => (a.type === "setCollapsed" ? [a.groupId] : [])));
  state.expected = state.expected.filter((e) => !replaced.has(e.groupId));
  const done = new Map<number, boolean>();
  for (const a of applied) if (a.type === "setCollapsed") done.set(a.groupId, a.collapsed);
  for (const [groupId, collapsed] of done) state.expected.push({ groupId, collapsed, at: now });
  return state;
}

class Ctx {
  actions: Action[] = [];
  state: WindowState;

  constructor(
    private snap: Snapshot,
    prev: WindowState,
    private now: number,
  ) {
    this.state = structuredClone(prev);
    this.state.expected = this.state.expected.filter((e) => now - e.at < EXPECTED_CHANGE_TTL_MS);
    for (const [tabId, at] of Object.entries(this.state.recentlyCreated)) {
      if (now - at >= RECENTLY_CREATED_MS) delete this.state.recentlyCreated[Number(tabId)];
    }
  }

  handle(input: Input): void {
    switch (input.type) {
      case "command":
        this.onCommand(input.command);
        break;
      case "tabActivated":
        this.onTabActivated(input.tabId);
        break;
      case "tabCreated":
        this.onTabCreated(input.tabId);
        break;
      case "tabAttached":
        if (this.tab(input.tabId)?.active) this.onTabActivated(input.tabId);
        break;
      case "tabReplaced":
        this.onTabReplaced(input.removedTabId, input.addedTabId);
        break;
      case "tabUpdated":
        if (input.groupChanged) this.onTabGroupChanged(input.tabId);
        if (this.state.recentlyCreated[input.tabId] !== undefined) this.addBlankTabToCurrentGroup(input.tabId);
        break;
      case "tabRemoved":
        this.onTabRemoved(input.tabId);
        break;
      case "groupUpdated":
        this.onGroupUpdated(input.groupId, input.collapsed);
        break;
      case "groupRemoved":
        this.forgetGroup(input.groupId);
        break;
      case "tabsMoved":
        break;
    }
    this.keepStraysBelowGroups();
    this.prune();
  }

  // --- snapshot helpers ---

  private tab(id: number): TabInfo | undefined {
    return this.snap.tabs.find((t) => t.id === id);
  }

  private group(id: number): GroupInfo | undefined {
    return this.snap.groups.find((g) => g.id === id);
  }

  private activeTab(): TabInfo | undefined {
    return this.snap.tabs.find((t) => t.active);
  }

  private tabsIn(groupId: number): TabInfo[] {
    return this.snap.tabs.filter((t) => t.groupId === groupId).sort((a, b) => a.index - b.index);
  }

  // --- handlers ---

  private onCommand(command: string): void {
    const order = groupOrder(this.snap);
    const activeGroup = this.activeTab()?.groupId ?? NO_GROUP;

    let target: number | undefined;
    const goTo = /^go-to-group-(\d)$/.exec(command);
    if (goTo) {
      target = order[Number(goTo[1]) - 1];
    } else if (command === "next-group" || command === "previous-group") {
      if (order.length === 0) return;
      const from = activeGroup !== NO_GROUP ? activeGroup : this.state.currentGroupId;
      const i = from === null ? -1 : order.indexOf(from);
      const step = command === "next-group" ? 1 : -1;
      if (i === -1) target = step === 1 ? order[0] : order[order.length - 1];
      else target = order[(i + step + order.length) % order.length];
    }

    if (target === undefined || target === activeGroup) return;
    this.enterGroup(target, true);
  }

  private onTabActivated(tabId: number): void {
    const tab = this.tab(tabId);
    if (!tab || tab.groupId === NO_GROUP) return;
    this.state.lastUsedTab[tab.groupId] = tabId;
    // Skip stale activations: a later one is already queued and will win.
    if (tab.active && tab.groupId !== this.state.currentGroupId) this.enterGroup(tab.groupId, false);
  }

  private onTabCreated(tabId: number): void {
    this.state.recentlyCreated[tabId] = this.now;
    this.addBlankTabToCurrentGroup(tabId);
  }

  private onTabReplaced(oldId: number, newId: number): void {
    for (const [groupId, lastTab] of Object.entries(this.state.lastUsedTab)) {
      if (lastTab === oldId) this.state.lastUsedTab[Number(groupId)] = newId;
    }
    const created = this.state.recentlyCreated[oldId];
    if (created !== undefined) {
      delete this.state.recentlyCreated[oldId];
      this.state.recentlyCreated[newId] = created;
    }
  }

  private onTabRemoved(tabId: number): void {
    for (const [groupId, lastTab] of Object.entries(this.state.lastUsedTab)) {
      if (lastTab === tabId) delete this.state.lastUsedTab[Number(groupId)];
    }
    delete this.state.recentlyCreated[tabId];
  }

  private onTabGroupChanged(tabId: number): void {
    const tab = this.tab(tabId);
    if (!tab) return;
    for (const [groupId, lastTab] of Object.entries(this.state.lastUsedTab)) {
      if (lastTab === tabId && Number(groupId) !== tab.groupId) delete this.state.lastUsedTab[Number(groupId)];
    }
    if (tab.active) this.onTabActivated(tabId);
  }

  private onGroupUpdated(groupId: number, collapsed: boolean): void {
    const known = this.state.collapsed[groupId];
    this.state.collapsed[groupId] = collapsed;

    const match = this.state.expected.findIndex((e) => e.groupId === groupId && e.collapsed === collapsed);
    if (match !== -1) {
      this.state.expected.splice(match, 1);
      return;
    }

    // Header click: collapsed -> expanded that we didn't cause. Skip if it's already collapsed again (stale event).
    if (known === true && !collapsed && this.group(groupId)?.collapsed === false) {
      // Chrome also expands a collapsed group when one of its tabs gets activated some other way (e.g. tab search).
      // That tab was picked on purpose: keep it instead of switching to the group's last-used tab.
      const active = this.activeTab();
      const keepActive = active?.groupId === groupId;
      if (keepActive) this.state.lastUsedTab[groupId] = active.id;
      this.enterGroup(groupId, !keepActive);
    }
  }

  private addBlankTabToCurrentGroup(tabId: number): void {
    const tab = this.tab(tabId);
    if (!tab || !isBlankNewTab(tab)) return;
    const groupId = this.state.currentGroupId;
    if (groupId === null) return;
    // All groups collapsed means "I'm outside any space": leave the tab ungrouped.
    if (this.snap.groups.every((g) => g.collapsed)) return;
    const groupTabs = this.tabsIn(groupId);
    const last = groupTabs[groupTabs.length - 1];
    if (!last) return;

    // After removing the tab from its old spot, indices past it shift down by one.
    const index = tab.index > last.index ? last.index + 1 : last.index;
    this.actions.push({ type: "addTabToGroup", tabId, groupId, index });
    this.state.lastUsedTab[groupId] = tabId;
    if (this.group(groupId)?.collapsed && tab.active) this.setCollapsed(groupId, false);
    delete this.state.recentlyCreated[tabId];
  }

  // --- shared steps ---

  /** Activate (unless skipped), expand target, collapse others, set current. Order matters. */
  private enterGroup(groupId: number, activate: boolean): void {
    const groupTabs = this.tabsIn(groupId);
    if (groupTabs.length === 0) return;

    if (activate) {
      const lastId = this.state.lastUsedTab[groupId];
      const tab = groupTabs.find((t) => t.id === lastId) ?? groupTabs[0]!;
      if (!tab.active) this.actions.push({ type: "activateTab", tabId: tab.id });
      this.state.lastUsedTab[groupId] = tab.id;
    }

    if (this.group(groupId)?.collapsed) this.setCollapsed(groupId, false);
    for (const g of this.snap.groups) {
      if (g.id !== groupId && !g.collapsed && this.tabsIn(g.id).length > 0) this.setCollapsed(g.id, true);
    }
    this.state.currentGroupId = groupId;
  }

  private setCollapsed(groupId: number, collapsed: boolean): void {
    this.actions.push({ type: "setCollapsed", groupId, collapsed });
  }

  /** Move stray tabs that sit above any group to the bottom of the window, keeping their order. */
  private keepStraysBelowGroups(): void {
    const lastGroupIndex = Math.max(-1, ...this.snap.tabs.filter((t) => t.groupId !== NO_GROUP).map((t) => t.index));
    const joiningGroup = new Set(this.actions.flatMap((a) => (a.type === "addTabToGroup" ? [a.tabId] : [])));
    const strays = this.snap.tabs
      .filter((t) => !t.pinned && t.groupId === NO_GROUP && t.index < lastGroupIndex && !joiningGroup.has(t.id))
      .sort((a, b) => a.index - b.index);
    for (const t of strays) this.actions.push({ type: "moveTabToEnd", tabId: t.id });
  }

  private forgetGroup(groupId: number): void {
    delete this.state.lastUsedTab[groupId];
    delete this.state.collapsed[groupId];
    this.state.expected = this.state.expected.filter((e) => e.groupId !== groupId);
    if (this.state.currentGroupId === groupId) this.state.currentGroupId = null;
  }

  /** Drop state for groups gone from the window, and learn the collapsed state of groups seen for the first time. */
  private prune(): void {
    const open = new Set(this.snap.groups.map((g) => g.id));
    const known = new Set([
      ...Object.keys(this.state.lastUsedTab),
      ...Object.keys(this.state.collapsed),
      ...this.state.expected.map((e) => String(e.groupId)),
      ...(this.state.currentGroupId === null ? [] : [String(this.state.currentGroupId)]),
    ]);
    for (const id of known) if (!open.has(Number(id))) this.forgetGroup(Number(id));
    for (const g of this.snap.groups) {
      if (this.state.collapsed[g.id] === undefined) this.state.collapsed[g.id] = g.collapsed;
    }
  }
}

function isBlankNewTab(tab: TabInfo): boolean {
  const url = tab.pendingUrl || tab.url || "";
  const isNewTabPage = url.startsWith("chrome://newtab") || url.startsWith("chrome://new-tab-page");
  return isNewTabPage && !tab.pinned && tab.groupId === NO_GROUP;
}
