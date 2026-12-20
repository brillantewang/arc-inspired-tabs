# Arc Inspired Tabs — Spec

A personal Chrome extension (Manifest V3, TypeScript) that makes Chrome tab groups behave like Arc spaces.

## Problem Statement

Arc's desktop app stops working on Dec 22, 2026. I'm moving to Chrome, which now has vertical tabs and tab groups, but switching between groups is slow and clunky compared to Arc spaces:

- No single keystroke to jump to a group the way Ctrl+1 jumped to an Arc space.
- Cmd+T, and links opened from other apps, open a loose tab at the end of the window instead of inside the group I'm working in.
- Clicking a group's header only expands it. It doesn't take me into that group.
- Other groups stay expanded, so the vertical tab list never feels like "I'm in one space".

## Solution

An unpacked extension, loaded in both my Chrome profiles (Personal and Work), that adds Arc-style switching between groups:

- **Ctrl+1–9** goes to group N, counting top to bottom in the vertical tab list.
- **Ctrl+, / Ctrl+.** goes to the previous or next group, wrapping around.
- **New tabs** (Cmd+T, the + button, links from other apps or from favorites) open at the bottom of the current group.
- Going into a group, whether by shortcut or by clicking its header to expand it, expands that group, collapses every other group, and opens the tab I last used in that group (or its first tab if there's no history).

Arc concepts map to Chrome like this:

| Arc | Chrome + this extension |
|---|---|
| Space | Tab group (a Chrome saved group) |
| Favorites (shared across spaces) | Chrome pinned tabs. They sit above all groups, not inside any group. Chrome's built-in Cmd+1–8 jumps to them |
| Pinned tabs within a space | All tabs in a group (no auto-close for now) |
| Today tabs | Not modeled yet (see Out of Scope) |
| Switching spaces | Going into a group: expand it, collapse the rest |

## Glossary

- **Group**: a Chrome tab group in the current window. Chrome saves groups by default, so a closed group still shows in the top bar.
- **Open group**: a group with tabs in the current window. Only open groups can be seen or controlled by the extension.
- **Group order**: open groups sorted by the position of their first tab in the window (top to bottom in vertical tabs). Group N is the Nth group in this order, counting from 1.
- **Favorite**: a pinned tab. Pinned tabs always sit before any group and can never be in a group.
- **Stray tab**: an ungrouped, unpinned tab (for example a new tab opened while the current group is collapsed).
- **Current group**: the group I was last in for a given window. It stays the same while I'm on a favorite or a stray tab. It's cleared when that group closes or no longer exists.
- **Last-used tab**: for each group, the tab in it I most recently had active.
- **Enter a group**: make it the current group, expand it, collapse all other open groups in the window, and activate its last-used tab (or its first tab if that's unknown or gone).

## User Stories

1. As a former Arc user, I want Ctrl+1 to take me to my first group, so that I can jump to a space with one keystroke like in Arc.
2. As a former Arc user, I want Ctrl+2 through Ctrl+9 to take me to groups 2–9, so that I can reach any of my spaces directly.
3. As a user, I want group numbers to follow the top-to-bottom order in the vertical tab list, so that I can see what each number means and change it by dragging groups.
4. As a user, I want Ctrl+N to do nothing when there's no group N, so that a stray keypress can't take me somewhere unexpected.
5. As a user, I want Ctrl+N to do nothing when I'm already on a tab in group N, so that pressing it twice doesn't disturb anything.
6. As a user, I want Ctrl+N to take me into group N even when group N is my current group but I'm on a favorite, so that I can get back from a favorite to my space.
7. As a user, I want entering a group to open the tab I last used in it, so that I pick up where I left off.
8. As a user, I want entering a group to open its first tab when there's no last-used tab (for example after restarting Chrome, or when that tab was closed), so that I always land somewhere sensible.
9. As a user, I want entering a group to collapse every other group, so that the vertical tab list shows only the space I'm in.
10. As a user, I want entering a group to expand it, so that I can see its tabs.
11. As a user, I want clicking a collapsed group's header to take me into that group, not just expand it, so that clicking feels like choosing a space.
12. As a user, I want clicking a tab in another group to make that group current and collapse the others, so that the current group is always the one I'm actually in, however I got there.
13. As a user, when I collapse my current group by clicking its header, I want Chrome's own behavior to apply (it moves me to a tab outside the group, and if that tab is in another group, I enter that group), so that the extension adds no surprises of its own.
14. As a user, I want Ctrl+. to take me to the next group and Ctrl+, to the previous one, so that I can step through spaces like Cmd+Option+arrow in Arc.
15. As a user, I want cycling to wrap from the last group to the first and back, so that I never get stuck at the end.
16. As a user, I want cycling to skip favorites and stray tabs, so that it only moves between spaces.
17. As a user, I want Ctrl+. to go to group 1 and Ctrl+, to the last group when I have no current group, so that cycling still works right after a restart.
18. As a user, I want to close a group with Chrome's own Cmd+Ctrl+W and have the extension handle it cleanly, so that the group stays saved in Chrome's top bar and the extension forgets it as current.
19. As a user, I want Cmd+T to open the new tab at the bottom of my current group, so that new tabs land in the space I'm working in.
20. As a user, I want the + button to behave the same as Cmd+T, so that both ways of opening a blank tab agree.
21. As a user, I want links opened from other apps to open at the bottom of my current group, so that they land in the space I'm working in.
22. As a user, I want Cmd+T or a link opened on a favorite to go into my current group, so that favorites act as shared tabs that sit above my spaces, like Arc.
23. As a user, I want a new tab to open as a normal stray tab when I have no current group, so that nothing breaks after a restart or after closing a group.
24. As a user, I want a new tab to open as a normal stray tab when my current group is collapsed, so that I can still open an ungrouped tab on purpose.
25. As a user, I want links I click inside a group to stay in that group next to the tab I clicked (Chrome's own behavior), so that browsing within a space keeps its tabs together.
26. As a user, I want stray tabs to always sit below my groups, even if I drag one above them, so that loose tabs have one predictable place.
27. As a user, I want my pinned tabs to act as Arc Favorites, sitting above all groups and never inside one, so that they're always one click (or Chrome's Cmd+1–8) away.
28. As a user with several windows, I want each window to have its own current group and last-used tabs, so that windows don't interfere with each other.
29. As a user with a Personal and a Work profile, I want the extension to run separately in each, so that my two profiles stay independent.
30. As a user, I want Ctrl+1, Ctrl+, and Ctrl+. set automatically when I install, so that the most-used shortcuts work right away.
31. As a user, I want a README checklist for setting Ctrl+2–9 at `chrome://extensions/shortcuts` in each profile, so that setting up the shortcuts Chrome won't assign automatically takes only a minute.
32. As a user, I want the extension's own expanding and collapsing not to set off its "I clicked a header" handling, so that it doesn't loop or flicker.
33. As a user, I want the extension to keep working after Chrome stops its background script to save resources, so that the current group and last-used tabs aren't forgotten in the middle of a session.

## Implementation Decisions

- **Platform**: Manifest V3 extension, loaded unpacked from the repo's build output. Not published to the Chrome Web Store.
- **Stack**: TypeScript, bundled with esbuild into a single background service worker. npm, vitest, `@types/chrome`. No runtime dependencies.
- **Permissions**: `tabs`, `tabGroups`, `storage`. No host permissions.
- **Chrome limits the design follows**:
  - Extensions can't see, reopen, close, or delete saved groups, or read the order of the top bar. So everything works only on **open** groups in the current window.
  - Removing all of a group's tabs with `tabs.remove` deletes the saved group from the top bar. So the extension has no close-group command. Chrome's own Cmd+Ctrl+W closes a group and keeps it saved.
  - Extensions can't take over Cmd+T. The extension reacts to new tabs after they're created instead.
  - There's no event for clicking a group header. The extension watches for a group changing from collapsed to expanded instead.
  - Chrome assigns default keys to only 4 commands at install. The extension uses 3. The others are declared without keys and set by hand.
- **Commands** (11): `go-to-group-1` … `go-to-group-9`, `previous-group`, `next-group`. Default keys use MacCtrl: Ctrl+1, Ctrl+Comma (previous), Ctrl+Period (next). Ctrl+2–9 are declared without default keys. Chrome only accepts A–Z, 0–9, Comma, Period, Home, End, PageUp, PageDown, Space, Insert, Delete, arrow keys and media keys, so `[` and `]` can't be used.
- **Service worker basics**: register every listener synchronously at the top level of the worker. Commands act on the window of the `tab` argument that `onCommand` passes, not on a guess at the focused window.
- **Architecture: a pure decision core plus a thin Chrome adapter.** This is the single testing seam.
  - **Decision core** (pure, no `chrome.*`): takes a window snapshot, the extension's stored state, and an input, and returns a list of actions to apply.
    - Snapshot: the window's tabs (id, index, pinned, groupId, active) and its open groups (id, collapsed).
    - Inputs: a command; a tab activated; a tab created; a tab's group changed; a tab moved in from another window; a tab replaced by another; a tab removed; tabs or groups moved; a group's collapsed state changed; a group removed.
    - Actions, roughly: activate tab, set a group collapsed or expanded, move a tab into a group at its end, move a stray tab to the end of the window, update stored state.
  - **Chrome adapter**: subscribes to `chrome.commands.onCommand`, `chrome.tabs.onActivated/onCreated/onUpdated/onRemoved/onAttached/onDetached/onReplaced`, `chrome.tabs.onMoved`, `chrome.tabGroups.onUpdated/onMoved/onRemoved`, and `chrome.windows.onRemoved`. For each event it loads stored state, builds a fresh snapshot, calls the core, carries out the returned actions in order, and then saves the state the core gives back for what was carried out (see "Carrying out a decision"). The adapter stays as thin as possible: all decisions, including expected-change bookkeeping, live in the core.
  - **One event at a time**: every event goes through a single promise queue, so handlers never interleave. Each queued job reads state and queries a fresh snapshot only when its turn comes. Events caused by a job's own actions are queued behind it, so saving state after the actions is early enough for those events to see it.
- **Carrying out a decision**: the core also works out the state to save after the adapter carries out a decision, given which actions Chrome accepted.
  - Expected-change records are stamped with the time the actions were carried out, not the time they were decided, so they don't expire before their events arrive.
  - A record is kept only for a collapse or expand Chrome accepted. An action that fails leaves no record.
  - Chrome refuses tab edits while I'm dragging a tab ("cannot be edited right now"). When that happens, the adapter drops the rest of the actions, since they were decided from a snapshot taken before the drag. The core discards the decision's state changes, keeping only records for the collapses and expands that already happened. After a short wait (200ms), the adapter re-runs the whole job: fresh state, fresh snapshot, decide again. It gives up after ~10s.
- **Group order** is worked out from the tabs (the lowest tab index in each group), not from `tabGroups.query` results, since their order isn't guaranteed.
- **State** (per window, keyed by windowId), stored in `chrome.storage.session`:
  - the current group id
  - the last-used tab id for each group
  - the last known `collapsed` value of each group
  - the expected-change records (see below)

  This survives Chrome stopping the background script but is cleared when Chrome restarts (and when the extension is reloaded during development). That's why there's no last-used tab after a restart. Groups get new ids after a restart anyway, so nothing is lost by not saving it permanently.
- **Entering a group**, in this order (the order matters, because collapsing the group that holds the active tab makes Chrome pick some other tab):
  1. Activate the target's last-used tab if it still exists in the group, otherwise its lowest-index tab.
  2. Expand the target if it's collapsed.
  3. Collapse every other open group in the window that isn't already collapsed.
  4. Set the target as current.

  Only changes that differ from the snapshot are emitted.
- **Tab activated**: if the tab is in a group, record it as that group's last-used tab. If that group isn't the current group, enter it, minus the tab activation since the tab is already active. Activating a favorite or stray tab changes nothing.
- **Group updated**: `tabGroups.onUpdated` passes only the group, with no list of what changed, and it also fires on title and color changes. The core compares the group's `collapsed` against the cached value to tell what changed, then updates the cache.
  - Collapsed → expanded, and not expected: enter that group. If the active tab is already in that group, Chrome expanded it to show a tab I picked some other way (e.g. tab search), and this event may arrive before that tab's activation. So enter without activating, and record the active tab as the group's last-used tab.
  - Expanded → collapsed: nothing (Chrome may then activate another tab, which goes through the tab-activated handling).
  - Any other change: nothing.
- **Ignoring the extension's own changes**: for every collapse or expand the core emits and Chrome accepts, the core adds an expected-change record (group id, new state, timestamp of when Chrome got the change) to stored state. A matching group-updated event uses up the record and is ignored. Because the core only emits real changes, every record should get a matching event. Records expire after a short time (2s) anyway.
- **Tab created**: Chrome doesn't say where a new tab came from, so every new tab gets the same rule, whatever opened it (Cmd+T, the + button, another app, a favorite, a bookmark, Cmd+Shift+T, another extension).
  - If the tab is ungrouped and unpinned, and the window has a current group that still exists and is expanded: move the tab to the end of that group and add it to the group. If the tab is active, record it as the group's last-used tab (adding a tab to a group doesn't fire `onActivated`). A background tab doesn't become last-used, so entering the group later doesn't land on a tab I never looked at.
  - Otherwise, leave it alone. A collapsed current group means I've stepped out of that space (e.g. by collapsing its header), so a new tab stays ungrouped. A tab that Chrome already put in a group (a link opened from a grouped tab, which Chrome places next to its opener) stays where Chrome put it.
- **Tab moved in from another window** (`tabs.onAttached`): this isn't a new tab, so it never joins the current group. The strays-below-groups rule still applies, and if it's active and in a group, it's handled like tab activated.
- **Tab replaced** (`tabs.onReplaced`, e.g. Chrome swapping in a prerendered page): the new tab takes the old tab's place as last-used tab. The event has no window id, so the adapter looks it up from the new tab.
- **Tab moved into or out of a group** (`tabs.onUpdated` groupId change, e.g. dragging): if it left a group where it was the last-used tab, clear that entry. If it's active and joined a group, handle it like tab activated.
- **Cycling**: `next-group` and `previous-group` find the current group's position in the group order and move ±1 with wraparound. With no current group (or one that's gone), next goes to group 1 and previous goes to the last group. Does nothing with zero open groups. With one open group, does nothing if already on a tab in it, otherwise enters it.
- **go-to-group-N**: does nothing if N is greater than the number of open groups, or if the active tab is already in group N. Otherwise enters group N.
- **Stray tabs stay below groups**: after every event, any stray tab positioned above a group's tab is moved to the end of the window (keeping their relative order), except a tab the same event is moving into a group. This also catches a link opened from a favorite that stays ungrouped (no current group, or a collapsed one), which Chrome places right after the pinned tabs. Chrome can't block a drag, so a stray dragged above or among the groups snaps back on drop. The adapter also listens to `tabs.onMoved`, `tabGroups.onMoved` and pin changes in `tabs.onUpdated` for this (unpinning the last favorite doesn't change its index, so no move event fires). Chrome refuses tab edits mid-drag, so the job re-runs once the drag ends and decides from where the tab was dropped (see "Carrying out a decision").
- **Group removed / tab removed / tab detached / window removed**: drop stored state for whatever went away. If the removed group was current, clear the current group. A tab moved into another window is treated as removed from the old window and moved in to the new one.
- **Windows**: all state is per window.

## Testing Decisions

- **One seam: the decision core.** Tests give it a snapshot, stored state, and an input, and check the returned actions and new state. They never call `chrome.*` and don't check internal helpers.
- **Good tests** describe behavior a user would recognize ("Ctrl+. from the last group wraps to group 1", "Cmd+T on a favorite goes into the current group"), not how the core is built. Build snapshots with a small fixture helper so each test reads like a scenario.
- **What to cover:**
  - Group order, including when groups have been dragged around.
  - go-to-group-N: does nothing when N is too high or you're already there; enters from a favorite.
  - Cycling: wraparound, no current group, one group, zero groups.
  - Entering a group: last-used tab, falling back to the first tab, collapsing the other groups.
  - Header-expand vs the extension's own expand.
  - New tabs: joining the current group, staying ungrouped with no current group or a collapsed one, tabs Chrome already grouped, background tabs not becoming last-used.
  - Cleaning up state when tabs and groups are removed.
  - The order of actions: activate before expand before collapse.
  - Telling what changed in a group update: collapsed, expanded, or only title/color.
  - Expected-change records: added for the extension's own collapses and expands, used up by the matching event, expired after the timeout, timed from when the actions were carried out, kept only for actions Chrome accepted.
  - A decision interrupted by a drag: its state changes are discarded, and the re-run decides from where the tab was dropped.
  - A header expand caused by activating a tab in a collapsed group from elsewhere keeps that tab.
  - Tabs moved in from another window: never put into the current group; active grouped ones enter their group.
  - Replaced tabs keep their place as last-used.
  - Only emitting changes that differ from the snapshot.
  - Stray tabs above or between groups move to the bottom; favorites and strays already at the bottom don't.
- **Not unit-tested:** the Chrome adapter (event queue, building snapshots, carrying out actions). It gets checked by hand against a short checklist in the README: load unpacked, try each shortcut, click a header, Cmd+T from a favorite, open a link from another app, restart Chrome.
- **Prior art:** none. This is a new repo.

## Out of Scope

- Auto-closing Today-style tabs, including a per-tab "keep" marker. Possible v2.
- Reopening closed groups, or Ctrl+N reaching closed groups. Chrome doesn't let extensions do this.
- Following the order of the top bar.
- Moving a tab into group N, or creating a group from a tab.
- A Ctrl+0 / "go to ungrouped" command.
- An extension shortcut for closing a group. Chrome's Cmd+Ctrl+W is the only way that keeps the group saved.
- Publishing to the Chrome Web Store, sync, or an options page.
- Non-Mac platforms. Shortcut defaults assume macOS (MacCtrl).

## Further Notes

- macOS shortcuts win over extension shortcuts. If Mission Control's "Switch to Desktop N" (Ctrl+1–9) is turned on, turn it off in System Settings → Keyboard → Keyboard Shortcuts. Include this in the README setup checklist.
- Chrome's built-in Cmd+Ctrl+W (close group) and Cmd+Ctrl+C (new tab in group) keep working alongside the extension.
- Chrome sends links from other apps to the most recently used profile's window, where they join that window's current group.
- Tabs opened from a stray tab (a link, Duplicate, "New tab to the right") also join the current group, at its bottom rather than next to the stray.
- Some tabs might be created ungrouped and then grouped a moment later: a saved group reopened from the top bar, a closed group reopened with Cmd+Shift+T or from History, Bookmarks' "Open all in new tab group", and tabs another extension puts in its own group. If the extension sees such a tab before Chrome groups it, it would move it into the current group. Check these by hand. If it happens, wait briefly (about 300ms) before deciding on new tabs.
