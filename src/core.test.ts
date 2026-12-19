import { describe, expect, it } from "vitest";
import {
  type Action,
  type Input,
  type Snapshot,
  type TabInfo,
  type WindowState,
  EXPECTED_CHANGE_TTL_MS,
  NO_GROUP,
  afterApplying,
  decide,
  emptyState,
  groupOrder,
} from "./core";

// --- fixtures ---

type Item =
  | { kind: "fav"; id: number }
  | { kind: "stray"; id: number; tab?: Partial<TabInfo> }
  | { kind: "group"; id: number; tabs: number[]; collapsed?: boolean };

const fav = (id: number): Item => ({ kind: "fav", id });
const stray = (id: number, tab?: Partial<TabInfo>): Item => ({ kind: "stray", id, tab });
const group = (id: number, tabs: number[], collapsed = false): Item => ({ kind: "group", id, tabs, collapsed });

/** Lay items out top to bottom; `active` is the active tab id. */
function win(items: Item[], active: number): Snapshot {
  const tabs: TabInfo[] = [];
  const groups: Snapshot["groups"] = [];
  const add = (id: number, extra: Partial<TabInfo>) =>
    tabs.push({ id, index: tabs.length, pinned: false, groupId: NO_GROUP, active: id === active, url: "https://example.com/", ...extra });
  for (const item of items) {
    if (item.kind === "fav") add(item.id, { pinned: true });
    else if (item.kind === "stray") add(item.id, item.tab ?? {});
    else {
      groups.push({ id: item.id, collapsed: item.collapsed ?? false });
      for (const t of item.tabs) add(t, { groupId: item.id });
    }
  }
  return { tabs, groups };
}

function state(partial: Partial<WindowState> = {}): WindowState {
  return { ...emptyState(), ...partial };
}

const NOW = 1_000_000;

const cmd = (command: string): Input => ({ type: "command", command });
const activated = (tabId: number): Input => ({ type: "tabActivated", tabId });
const created = (tabId: number): Input => ({ type: "tabCreated", tabId });
const attached = (tabId: number): Input => ({ type: "tabAttached", tabId });
const urlUpdated = (tabId: number): Input => ({ type: "tabUpdated", tabId, groupChanged: false });
const regrouped = (tabId: number): Input => ({ type: "tabUpdated", tabId, groupChanged: true });
const replaced = (removedTabId: number, addedTabId: number): Input => ({ type: "tabReplaced", addedTabId, removedTabId });
const tabRemoved = (tabId: number): Input => ({ type: "tabRemoved", tabId });
const groupUpdated = (groupId: number, collapsed: boolean): Input => ({ type: "groupUpdated", groupId, collapsed });
const groupRemoved = (groupId: number): Input => ({ type: "groupRemoved", groupId });
const moved: Input = { type: "tabsMoved" };

const activate = (tabId: number): Action => ({ type: "activateTab", tabId });
const collapse = (groupId: number): Action => ({ type: "setCollapsed", groupId, collapsed: true });
const expand = (groupId: number): Action => ({ type: "setCollapsed", groupId, collapsed: false });
const addTo = (groupId: number, tabId: number, index: number): Action => ({ type: "addTabToGroup", tabId, groupId, index });
const toEnd = (tabId: number): Action => ({ type: "moveTabToEnd", tabId });

// Three groups: A=10 (tabs 2,3), B=20 (tabs 4,5), C=30 (tab 6). Favorite 1, stray 7.
function threeGroups(active: number, opts: { collapsed?: number[] } = {}): Snapshot {
  const c = (id: number) => opts.collapsed?.includes(id) ?? false;
  return win([fav(1), group(10, [2, 3], c(10)), group(20, [4, 5], c(20)), group(30, [6], c(30)), stray(7)], active);
}

// --- tests ---

describe("group order", () => {
  it("follows the top-to-bottom position of each group's first tab", () => {
    expect(groupOrder(threeGroups(2))).toEqual([10, 20, 30]);
  });

  it("follows tab positions, not the order groups are listed in", () => {
    const snap = threeGroups(2);
    snap.groups.reverse();
    expect(groupOrder(snap)).toEqual([10, 20, 30]);
  });

  it("reflects dragging a group above another", () => {
    const snap = win([group(30, [6]), group(10, [2, 3]), group(20, [4, 5])], 2);
    expect(groupOrder(snap)).toEqual([30, 10, 20]);
  });
});

describe("go-to-group-N", () => {
  it("Ctrl+2 enters group 2: activates its first tab, collapses the others", () => {
    const { actions, state: s } = decide(threeGroups(2), state({ currentGroupId: 10 }), cmd("go-to-group-2"), NOW);
    expect(actions).toEqual([activate(4), collapse(10), collapse(30)]);
    expect(s.currentGroupId).toBe(20);
  });

  it("does nothing when there is no group N", () => {
    expect(decide(threeGroups(2), state(), cmd("go-to-group-4"), NOW).actions).toEqual([]);
  });

  it("does nothing when already on a tab in group N", () => {
    expect(decide(threeGroups(3), state({ currentGroupId: 10 }), cmd("go-to-group-1"), NOW).actions).toEqual([]);
  });

  it("enters the current group from a favorite", () => {
    const snap = threeGroups(1, { collapsed: [20, 30] });
    const { actions } = decide(snap, state({ currentGroupId: 10, lastUsedTab: { 10: 3 } }), cmd("go-to-group-1"), NOW);
    expect(actions).toEqual([activate(3)]);
  });
});

describe("entering a group", () => {
  it("opens the last-used tab", () => {
    const { actions } = decide(threeGroups(2), state({ lastUsedTab: { 20: 5 } }), cmd("go-to-group-2"), NOW);
    expect(actions[0]).toEqual(activate(5));
  });

  it("falls back to the first tab when the last-used tab is gone", () => {
    const { actions } = decide(threeGroups(2), state({ lastUsedTab: { 20: 99 } }), cmd("go-to-group-2"), NOW);
    expect(actions[0]).toEqual(activate(4));
  });

  it("activates, then expands the target, then collapses the others", () => {
    const snap = threeGroups(2, { collapsed: [20] });
    const { actions } = decide(snap, state({ currentGroupId: 10 }), cmd("go-to-group-2"), NOW);
    expect(actions).toEqual([activate(4), expand(20), collapse(10), collapse(30)]);
  });

  it("only emits changes that differ from the snapshot", () => {
    const snap = threeGroups(1, { collapsed: [10, 30] });
    const { actions } = decide(snap, state(), cmd("go-to-group-2"), NOW);
    expect(actions).toEqual([activate(4)]);
  });
});

describe("cycling", () => {
  it("Ctrl+. goes to the next group", () => {
    const { state: s } = decide(threeGroups(2), state({ currentGroupId: 10 }), cmd("next-group"), NOW);
    expect(s.currentGroupId).toBe(20);
  });

  it("Ctrl+. from the last group wraps to group 1", () => {
    const { actions, state: s } = decide(threeGroups(6), state({ currentGroupId: 30 }), cmd("next-group"), NOW);
    expect(actions[0]).toEqual(activate(2));
    expect(s.currentGroupId).toBe(10);
  });

  it("Ctrl+, from group 1 wraps to the last group", () => {
    const { state: s } = decide(threeGroups(2), state({ currentGroupId: 10 }), cmd("previous-group"), NOW);
    expect(s.currentGroupId).toBe(30);
  });

  it("from a favorite, steps from the current group", () => {
    const { state: s } = decide(threeGroups(1), state({ currentGroupId: 20 }), cmd("next-group"), NOW);
    expect(s.currentGroupId).toBe(30);
  });

  it("with no current group, Ctrl+. goes to group 1 and Ctrl+, to the last", () => {
    expect(decide(threeGroups(7), state(), cmd("next-group"), NOW).state.currentGroupId).toBe(10);
    expect(decide(threeGroups(7), state(), cmd("previous-group"), NOW).state.currentGroupId).toBe(30);
  });

  it("with one group, does nothing when already in it", () => {
    const snap = win([fav(1), group(10, [2, 3])], 2);
    expect(decide(snap, state({ currentGroupId: 10 }), cmd("next-group"), NOW).actions).toEqual([]);
  });

  it("with one group, enters it from a favorite", () => {
    const snap = win([fav(1), group(10, [2, 3])], 1);
    expect(decide(snap, state({ currentGroupId: 10 }), cmd("next-group"), NOW).actions).toEqual([activate(2)]);
  });

  it("with zero groups, does nothing", () => {
    const snap = win([fav(1), stray(7)], 1);
    expect(decide(snap, state(), cmd("next-group"), NOW).actions).toEqual([]);
    expect(decide(snap, state(), cmd("previous-group"), NOW).actions).toEqual([]);
  });
});

describe("tab activated", () => {
  it("clicking a tab in another group makes it current and collapses the others, without re-activating", () => {
    const { actions, state: s } = decide(threeGroups(5), state({ currentGroupId: 10 }), activated(5), NOW);
    expect(actions).toEqual([collapse(10), collapse(30)]);
    expect(s.currentGroupId).toBe(20);
    expect(s.lastUsedTab[20]).toBe(5);
  });

  it("switching tabs within the current group only records last-used", () => {
    const { actions, state: s } = decide(threeGroups(3), state({ currentGroupId: 10 }), activated(3), NOW);
    expect(actions).toEqual([]);
    expect(s.lastUsedTab[10]).toBe(3);
  });

  it("activating a favorite or stray tab changes nothing", () => {
    const before = state({ currentGroupId: 10, lastUsedTab: { 10: 3 } });
    for (const tabId of [1, 7]) {
      const { actions, state: s } = decide(threeGroups(tabId), before, activated(tabId), NOW);
      expect(actions).toEqual([]);
      expect(s.currentGroupId).toBe(10);
    }
  });
});

describe("group updated", () => {
  const known = (collapsed: Record<number, boolean>) => state({ currentGroupId: 10, collapsed });

  it("clicking a collapsed header enters that group", () => {
    const snap = threeGroups(2, { collapsed: [30] }); // 20 now expanded
    const { actions, state: s } = decide(snap, known({ 10: false, 20: true, 30: true }), groupUpdated(20, false), NOW);
    expect(actions).toEqual([activate(4), collapse(10)]);
    expect(s.currentGroupId).toBe(20);
  });

  it("a tab picked in a collapsed group from elsewhere (e.g. tab search) stays active when Chrome's expand arrives first", () => {
    const snap = threeGroups(5, { collapsed: [30] }); // Chrome expanded 20 to show tab 5
    const before = { ...known({ 10: false, 20: true, 30: true }), lastUsedTab: { 20: 4 } };
    const { actions, state: s } = decide(snap, before, groupUpdated(20, false), NOW);
    expect(actions).toEqual([collapse(10)]);
    expect(s.currentGroupId).toBe(20);
    expect(s.lastUsedTab[20]).toBe(5);

    const after = decide(snap, s, activated(5), NOW + 10);
    expect(after.actions).toEqual([]);
    expect(after.state.lastUsedTab[20]).toBe(5);
  });

  it("ignores the extension's own expand and uses up the record", () => {
    const snap = threeGroups(4, { collapsed: [10, 30] });
    const before = { ...known({ 10: false, 20: true, 30: true }), expected: [{ groupId: 20, collapsed: false, at: NOW - 100 }] };
    const { actions, state: s } = decide(snap, before, groupUpdated(20, false), NOW);
    expect(actions).toEqual([]);
    expect(s.expected).toEqual([]);
    expect(s.collapsed[20]).toBe(false);
  });

  it("treats an expand as a header click once its record has expired", () => {
    const snap = threeGroups(2, { collapsed: [30] });
    const before = {
      ...known({ 10: false, 20: true, 30: true }),
      expected: [{ groupId: 20, collapsed: false, at: NOW - EXPECTED_CHANGE_TTL_MS }],
    };
    const { actions, state: s } = decide(snap, before, groupUpdated(20, false), NOW);
    expect(actions).toEqual([activate(4), collapse(10)]);
    expect(s.expected.some((e) => e.groupId === 20 && !e.collapsed)).toBe(false);
  });

  it("collapsing a group does nothing", () => {
    const snap = threeGroups(2, { collapsed: [10] });
    const { actions, state: s } = decide(snap, known({ 10: false, 20: false, 30: false }), groupUpdated(10, true), NOW);
    expect(actions).toEqual([]);
    expect(s.collapsed[10]).toBe(true);
  });

  it("a title or color change does nothing", () => {
    const snap = threeGroups(2, { collapsed: [20, 30] });
    const { actions } = decide(snap, known({ 10: false, 20: true, 30: true }), groupUpdated(20, true), NOW);
    expect(actions).toEqual([]);
  });
});

describe("blank new tab (Cmd+T / + button)", () => {
  const newTab = (extra: Partial<TabInfo> = {}) => stray(8, { url: "", pendingUrl: "chrome://newtab/", ...extra });
  const layout = (tab: Item, collapsed: number[] = []) =>
    win([fav(1), group(10, [2, 3], collapsed.includes(10)), group(20, [4, 5], collapsed.includes(20)), tab], 8);
  const adds = (actions: Action[]) => actions.filter((x) => x.type === "addTabToGroup");

  it("moves into the bottom of the current group and becomes last-used", () => {
    const { actions, state: s } = decide(layout(newTab()), state({ currentGroupId: 10 }), created(8), NOW);
    expect(actions).toEqual([addTo(10, 8, 3)]);
    expect(s.lastUsedTab[10]).toBe(8);
  });

  it("from a favorite, goes into the current group", () => {
    const { actions } = decide(layout(newTab()), state({ currentGroupId: 20 }), created(8), NOW);
    expect(actions).toEqual([addTo(20, 8, 5)]);
  });

  it("into a collapsed current group: expands it, expecting the expand", () => {
    const prev = state({ currentGroupId: 10 });
    const d = decide(layout(newTab(), [10]), prev, created(8), NOW);
    expect(d.actions).toEqual([addTo(10, 8, 3), expand(10)]);
    expect(d.state.lastUsedTab[10]).toBe(8);
    expect(afterApplying(prev, d, d.actions, false, NOW).expected).toEqual([{ groupId: 10, collapsed: false, at: NOW }]);
  });

  it("stays a stray tab when every group is collapsed", () => {
    expect(adds(decide(layout(newTab(), [10, 20]), state({ currentGroupId: 10 }), created(8), NOW).actions)).toEqual([]);
  });

  it("stays a stray tab when there is no current group", () => {
    expect(adds(decide(layout(newTab()), state(), created(8), NOW).actions)).toEqual([]);
  });

  it("recognizes chrome://new-tab-page/ too", () => {
    const tab = newTab({ pendingUrl: undefined, url: "chrome://new-tab-page/" });
    expect(decide(layout(tab), state({ currentGroupId: 10 }), created(8), NOW).actions).toHaveLength(1);
  });

  it("leaves links alone, whether opened from a page or from another app", () => {
    const tab = newTab({ pendingUrl: "https://example.com/link" });
    expect(adds(decide(layout(tab), state({ currentGroupId: 10 }), created(8), NOW).actions)).toEqual([]);
  });

  it("re-checks when the URL arrives after creation", () => {
    const blankless = layout(newTab({ pendingUrl: undefined, url: "" }));
    const first = decide(blankless, state({ currentGroupId: 10 }), created(8), NOW);
    expect(adds(first.actions)).toEqual([]);

    const later = decide(layout(newTab()), first.state, urlUpdated(8), NOW + 50);
    expect(later.actions).toEqual([addTo(10, 8, 3)]);
  });

  it("does not re-check tabs created long ago", () => {
    const first = decide(layout(newTab({ pendingUrl: undefined, url: "" })), state({ currentGroupId: 10 }), created(8), NOW);
    const later = decide(layout(newTab()), first.state, urlUpdated(8), NOW + 60_000);
    expect(adds(later.actions)).toEqual([]);
  });

  it("places correctly when the new tab sits above the group", () => {
    const snap = win([fav(1), stray(8, { url: "chrome://newtab/" }), group(10, [2, 3])], 8);
    const { actions } = decide(snap, state({ currentGroupId: 10 }), created(8), NOW);
    expect(actions).toEqual([addTo(10, 8, 3)]);
  });
});

describe("tab moved into or out of a group", () => {
  it("clears last-used when the tab leaves its group", () => {
    const snap = win([group(10, [2]), stray(3)], 2);
    const { state: s } = decide(snap, state({ lastUsedTab: { 10: 3 } }), regrouped(3), NOW);
    expect(s.lastUsedTab[10]).toBeUndefined();
  });

  it("an active tab dragged into another group enters that group", () => {
    const snap = threeGroups(6);
    const { actions, state: s } = decide(snap, state({ currentGroupId: 10 }), regrouped(6), NOW);
    expect(actions).toEqual([collapse(10), collapse(20)]);
    expect(s.currentGroupId).toBe(30);
  });
});

describe("tab moved in from another window", () => {
  it("a blank new tab dragged in stays a stray tab", () => {
    const snap = win([fav(1), group(10, [2, 3]), group(20, [4, 5]), stray(8, { url: "chrome://newtab/" })], 8);
    const { actions, state: s } = decide(snap, state({ currentGroupId: 10 }), attached(8), NOW);
    expect(actions).toEqual([]);
    expect(s.lastUsedTab[10]).toBeUndefined();

    // Its URL settling afterwards doesn't put it in a group either.
    const later = decide(snap, s, urlUpdated(8), NOW + 50);
    expect(later.actions).toEqual([]);
  });

  it("a stray dropped above the groups moves to the bottom", () => {
    const snap = win([fav(1), stray(8), group(10, [2, 3])], 8);
    expect(decide(snap, state(), attached(8), NOW).actions).toEqual([toEnd(8)]);
  });

  it("an active tab dropped into a group enters that group", () => {
    const { actions, state: s } = decide(threeGroups(5), state({ currentGroupId: 10 }), attached(5), NOW);
    expect(actions).toEqual([collapse(10), collapse(30)]);
    expect(s.currentGroupId).toBe(20);
    expect(s.lastUsedTab[20]).toBe(5);
  });
});

describe("tab replaced by Chrome", () => {
  it("the new tab takes over as last-used, so entering the group still opens it", () => {
    const snap = threeGroups(2); // tab 5 was swapped for tab 50
    snap.tabs.find((t) => t.id === 5)!.id = 50;
    const after = decide(snap, state({ currentGroupId: 10, lastUsedTab: { 20: 5 } }), replaced(5, 50), NOW);
    expect(after.state.lastUsedTab).toEqual({ 20: 50 });

    const { actions } = decide(snap, after.state, cmd("go-to-group-2"), NOW + 10);
    expect(actions[0]).toEqual(activate(50));
  });

  it("a just-created blank tab that gets replaced still goes into the current group when its URL arrives", () => {
    const layout = (id: number, url: string) => win([fav(1), group(10, [2, 3]), stray(id, { url })], id);
    const first = decide(layout(8, ""), state({ currentGroupId: 10 }), created(8), NOW);
    const swapped = decide(layout(80, ""), first.state, replaced(8, 80), NOW + 10);
    const later = decide(layout(80, "chrome://newtab/"), swapped.state, urlUpdated(80), NOW + 20);
    expect(later.actions).toEqual([addTo(10, 80, 3)]);
  });
});

describe("carrying out a decision", () => {
  it("expects a change for every collapse and expand Chrome accepted", () => {
    const snap = threeGroups(2, { collapsed: [20] });
    const prev = state({ currentGroupId: 10 });
    const d = decide(snap, prev, cmd("go-to-group-2"), NOW);
    expect(afterApplying(prev, d, d.actions, false, NOW).expected).toEqual([
      { groupId: 20, collapsed: false, at: NOW },
      { groupId: 10, collapsed: true, at: NOW },
      { groupId: 30, collapsed: true, at: NOW },
    ]);
  });

  it("expected changes count from when Chrome got them, not when they were decided", () => {
    const snap = threeGroups(2, { collapsed: [20] });
    const prev = state({ currentGroupId: 10, collapsed: { 10: false, 20: true, 30: false } });
    const d = decide(snap, prev, cmd("go-to-group-2"), NOW);
    const saved = afterApplying(prev, d, d.actions, false, NOW + 5000);

    // The extension's own expand of group 20 arrives shortly after it was applied: still ignored.
    const echo = decide(threeGroups(4, { collapsed: [10, 30] }), saved, groupUpdated(20, false), NOW + 5100);
    expect(echo.actions).toEqual([]);
  });

  it("a drag interrupting a decision discards its changes and expects only what Chrome accepted", () => {
    // Ctrl+2 from group 1: activate 4, expand 20, collapse 10, collapse 30. Chrome goes busy after the expand.
    const snap = threeGroups(2, { collapsed: [20] });
    const prev = state({ currentGroupId: 10, collapsed: { 10: false, 20: true, 30: false } });
    const d = decide(snap, prev, cmd("go-to-group-2"), NOW);
    const saved = afterApplying(prev, d, d.actions.slice(0, 2), true, NOW + 50);
    expect(saved.currentGroupId).toBe(10);
    expect(saved.expected).toEqual([{ groupId: 20, collapsed: false, at: NOW + 50 }]);
  });

  it("after a drag, a stray dragged into a group is not moved back out by the re-run", () => {
    // Mid-drag snapshot: stray 7 hovering among the groups. Chrome refuses the move.
    const midDrag = win([group(10, [2, 3]), stray(7), group(20, [4, 5])], 2);
    const d = decide(midDrag, state(), moved, NOW);
    expect(d.actions).toEqual([toEnd(7)]);
    const saved = afterApplying(state(), d, [], true, NOW);

    // Dropped into group 20: the re-run sees a grouped tab and leaves it there.
    const dropped = win([group(10, [2, 3]), group(20, [7, 4, 5])], 2);
    expect(decide(dropped, saved, moved, NOW + 200).actions).toEqual([]);
  });

  it("a failed collapse leaves no expected change behind", () => {
    const snap = threeGroups(2);
    const prev = state({ currentGroupId: 10 });
    const d = decide(snap, prev, cmd("go-to-group-2"), NOW); // activate 4, collapse 10, collapse 30
    const saved = afterApplying(prev, d, d.actions.filter((a) => !(a.type === "setCollapsed" && a.groupId === 30)), false, NOW + 20);
    expect(saved.currentGroupId).toBe(20);
    expect(saved.expected).toEqual([{ groupId: 10, collapsed: true, at: NOW + 20 }]);
  });
});

describe("cleaning up state", () => {
  it("removing a tab drops it as last-used", () => {
    const { state: s } = decide(threeGroups(2), state({ lastUsedTab: { 10: 3, 20: 5 } }), tabRemoved(3), NOW);
    expect(s.lastUsedTab).toEqual({ 20: 5 });
  });

  it("removing the current group (e.g. Cmd+Ctrl+W) clears it and its state", () => {
    const snap = win([fav(1), group(20, [4, 5])], 1);
    const before = state({ currentGroupId: 10, lastUsedTab: { 10: 3, 20: 5 }, collapsed: { 10: false, 20: true } });
    const { state: s } = decide(snap, before, groupRemoved(10), NOW);
    expect(s.currentGroupId).toBeNull();
    expect(s.lastUsedTab).toEqual({ 20: 5 });
    expect(s.collapsed).toEqual({ 20: true });
  });

  it("drops state for groups no longer in the window", () => {
    const snap = win([fav(1), group(20, [4, 5])], 1);
    const before = state({ currentGroupId: 10, lastUsedTab: { 10: 3 }, collapsed: { 10: false } });
    const { state: s } = decide(snap, before, activated(1), NOW);
    expect(s.currentGroupId).toBeNull();
    expect(s.lastUsedTab).toEqual({});
    expect(s.collapsed).toEqual({ 20: false });
  });
});

describe("stray tabs stay below groups", () => {
  it("a stray dragged above a group moves back to the bottom", () => {
    const snap = win([fav(1), stray(7), group(10, [2, 3]), group(20, [4, 5])], 2);
    expect(decide(snap, state({ currentGroupId: 10 }), moved, NOW).actions).toEqual([toEnd(7)]);
  });

  it("strays between groups move to the bottom, keeping their order", () => {
    const snap = win([group(10, [2, 3]), stray(7), stray(8), group(20, [4, 5]), stray(9)], 2);
    expect(decide(snap, state(), moved, NOW).actions).toEqual([toEnd(7), toEnd(8)]);
  });

  it("strays already below every group stay put", () => {
    expect(decide(threeGroups(2), state(), moved, NOW).actions).toEqual([]);
  });

  it("leaves favorites alone", () => {
    const snap = win([fav(1), group(10, [2, 3])], 2);
    expect(decide(snap, state(), moved, NOW).actions).toEqual([]);
  });

  it("a link opened from a favorite lands below the groups", () => {
    const snap = win([fav(1), stray(8), group(10, [2, 3])], 8);
    expect(decide(snap, state(), created(8), NOW).actions).toEqual([toEnd(8)]);
  });

  it("a Cmd+T tab going into a group isn't also moved to the bottom", () => {
    const snap = win([fav(1), stray(8, { url: "chrome://newtab/" }), group(10, [2, 3])], 8);
    const { actions } = decide(snap, state({ currentGroupId: 10 }), created(8), NOW);
    expect(actions).toEqual([addTo(10, 8, 3)]);
  });

  it("with no groups, does nothing", () => {
    expect(decide(win([fav(1), stray(7)], 7), state(), moved, NOW).actions).toEqual([]);
  });
});
