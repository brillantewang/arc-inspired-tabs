# Arc Inspired Tabs

A personal Chrome extension that makes tab groups work like Arc spaces. It's built for macOS with Chrome's vertical tabs. See `SPEC.md` for the full design.

- **Ctrl+1–9:** go to group N, counting top to bottom.
- **Ctrl+, / Ctrl+.:** go to the previous or next group, wrapping around.
- **Going into a group** (by shortcut or by clicking its header) expands it, collapses every other group, and opens the tab you last used there.
- **New tabs** (Cmd+T, the + button, links from other apps or from favorites) open at the bottom of the current group. If the current group is collapsed, the tab stays ungrouped.
- **Ungrouped tabs** always sit below the groups.
- **Pinned tabs** act as Arc Favorites. Chrome's Cmd+1–8 jumps to them.
- **Closing a group:** use Chrome's own **Cmd+Ctrl+W**. It keeps the group saved in the top bar, where you can click it to reopen. Extensions can't do this: removing a group's tabs deletes the saved group.

## Build

```sh
npm install
npm run build      # outputs dist/
npm test           # unit tests for the decision core
npm run typecheck
```

## Setup (do this in each profile)

1. **Load the extension:** go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose `dist/`.
2. **Set the shortcuts:** go to `chrome://extensions/shortcuts`. Under Arc Inspired Tabs, check that these are set, and set any that are missing:
   - [ ] Go to group 1: Ctrl+1
   - [ ] Go to group 2: Ctrl+2
   - [ ] Go to group 3: Ctrl+3
   - [ ] Go to group 4: Ctrl+4
   - [ ] Go to group 5: Ctrl+5
   - [ ] Go to group 6: Ctrl+6
   - [ ] Go to group 7: Ctrl+7
   - [ ] Go to group 8: Ctrl+8
   - [ ] Go to group 9: Ctrl+9
   - [ ] Previous group: Ctrl+Comma
   - [ ] Next group: Ctrl+Period

   Chrome sets only group 1, previous and next automatically. Set groups 2–9 yourself, and set any of the three it skipped because another extension already uses that key.
3. **Free up Ctrl+1–9 in macOS:** macOS shortcuts win over extension shortcuts. If "Switch to Desktop N" is turned on, turn it off in **System Settings → Keyboard → Keyboard Shortcuts → Mission Control**.
4. **Memory (optional):** turn on **Settings → Performance → Memory Saver**. Balanced works well. Chrome already pauses tabs in collapsed groups. Memory Saver also unloads the ones you haven't used in a while. Background: `docs/research/chrome-tab-memory.md`.

## Updating

After pulling or editing, run `npm run build`, then click the reload icon on the extension's card at `chrome://extensions`. Reloading clears the extension's memory of the current group and last-used tabs. So does restarting Chrome.

## Manual test checklist

The Chrome glue code (`src/background.ts`) isn't unit-tested, so check these by hand after changes:

- [ ] With 3 groups, Ctrl+1/2/3 enters each group: it expands, the others collapse, and the last-used tab opens.
- [ ] Ctrl+N for a group that doesn't exist, or the group you're already in, does nothing.
- [ ] From a favorite, Ctrl+N for the current group goes back into it.
- [ ] Ctrl+. and Ctrl+, cycle through the groups and wrap around.
- [ ] Clicking a collapsed group's header enters that group.
- [ ] Cmd+T inside a group puts the new tab at the bottom of that group.
- [ ] Cmd+T from a favorite puts the new tab in the current group.
- [ ] Cmd+T with the current group collapsed leaves the new tab ungrouped, at the bottom.
- [ ] Cmd+click a link in the middle of a group: the new tab opens next to that tab, not at the bottom of the group.
- [ ] A link opened from another app opens at the bottom of the current group.
- [ ] Reopening a group (from the top bar, with Cmd+Shift+T, or with Bookmarks' "Open all in new tab group") keeps its tabs in that group, not the current one.
- [ ] Tabs another extension puts in its own group (e.g. Claude in Chrome) stay in that group.
- [ ] Dragging an ungrouped tab above the groups makes it snap back to the bottom on drop.
- [ ] Unpinning a favorite moves it below the groups.
- [ ] Cmd+Ctrl+W closes the group, and it stays in the top bar. Clicking it reopens the group with its tabs.
- [ ] With two windows, each keeps its own current group.
- [ ] After restarting Chrome, Ctrl+. goes to group 1 and Ctrl+N opens each group's first tab.

If something misbehaves, click the **service worker** link on the extension's card and look for `[arc-inspired-tabs]` errors.
