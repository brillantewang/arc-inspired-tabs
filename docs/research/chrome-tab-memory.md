# How Chrome handles memory for inactive tabs and tab groups

Researched 2026-12-20. Current Mac stable is Chrome **159.0.8154.113** ([chromiumdash](https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Mac&num=1)). Source links below point at the `159.0.8154.113` tag unless noted. `CS` means Chromium source.

## Summary

- **Memory Saver** unloads ("discards") background tabs after a set time: **6h with Moderate, 4h with Balanced (the default), 2h with Maximum**. It's **off by default**. Tabs that are pinned, playing audio, have form edits, are on the exception list, and a few others are never discarded.
- **Collapsed groups:** Chrome **freezes** every tab in a collapsed group (it stops running JS). That saves CPU, but the page **stays in memory**. If a frozen tab's memory grows by 100 MB or more, Chrome discards it. Closed (saved) groups have no open tabs.
- **Pinned tabs** (your Favorites) are **never discarded by Chrome automatically**, not even under memory pressure.
- **`chrome.tabs.discard(tabId)`** skips **all** of Chrome's protections except "tab is active". An extension can unload a tab that has unsaved form input or is playing audio.
- **Recommendation:** turn on Memory Saver at **Maximum** and **don't build discarding into the extension yet**. If 2h is too slow, add an opt-in "discard a group's tabs 30 min after it's collapsed" with guards (see the end).

## 1. Memory Saver (tab discarding)

**What it does.** "Chrome deactivates tabs that you aren't currently using. When you access an inactive tab, it automatically reloads." ([Help](https://support.google.com/chrome/answer/12929150)). A discarded tab stays in the tab strip but "the page itself is gone, exactly as if the tab had been closed normally". Only the title and favicon stay ([Chrome for Developers](https://developer.chrome.com/blog/memory-and-energy-saver-mode)).

**Turning it on.** Settings > Performance > Memory Saver toggle ([Help](https://support.google.com/chrome/answer/12929150)). The pref `kMemorySaverModeState` defaults to `kDisabled`, and the mode defaults to `kMedium` ([CS prefs.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/components/performance_manager/user_tuning/prefs.cc)).

**Modes.** The settings UI labels match the internal modes like this ([CS settings_strings.grdp](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/app/settings_strings.grdp), [CS memory_page.html.ts](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/resources/settings/performance_page/memory_page.html.ts)). The timeouts come from [CS memory_saver_mode_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/memory_saver_mode_policy.cc):

| UI label | Internal mode | Hidden this long before discard | Stops discarding a tab after this many revisits |
|---|---|---|---|
| Moderate | `kConservative` | 6 h | 5 |
| Balanced (recommended) | `kMedium` | 4 h | 15 |
| Maximum | `kAggressive` | 2 h | 15 |

- The timer starts when a tab becomes **not visible** and is cancelled when you revisit the tab. Time spent asleep doesn't count toward it. A tab you've revisited more times than the cap is never discarded by Memory Saver ([CS memory_saver_mode_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/memory_saver_mode_policy.cc)).
- The Help page only says "longer / optimal / shorter period". The exact hours above are confirmed from source only.

**Exceptions list.** Settings > Performance > "Always keep these sites active" > Add ([Help](https://support.google.com/chrome/answer/12929150)). "Sites you add will always stay active and memory won't be freed up from them" ([CS settings_strings.grdp](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/app/settings_strings.grdp)). The list is a syncable profile pref ([CS prefs.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/components/performance_manager/user_tuning/prefs.cc)). Opted-out sites are also protected from urgent (memory-pressure) discards ([CS discard_eligibility_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/discard_eligibility_policy.cc)).

**Tabs that are never discarded automatically.** Help lists: audio/video playing or in a call, screen share, page notifications, active downloads, partly filled forms, pinned tabs, and USB/Bluetooth connections ([Help](https://support.google.com/chrome/answer/12929150)). The source list is longer ([CS discard_eligibility_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/discard_eligibility_policy.cc)):
- Visible tabs. On desktop, a tab hidden less than 10 min ago is also safe from urgent discards ([CS discard_eligibility_policy.h](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/discard_eligibility_policy.h)).
- Tabs that are audible, or were audible in the last 1 min.
- Picture-in-picture tabs, PDFs, and installed web apps.
- The **active tab of every window**, even windows you can't see.
- Pinned tabs, and tabs an extension marked `autoDiscardable: false`.
- Tabs with DevTools open.
- Tabs capturing camera, mic, window, or display, or connected to USB or Bluetooth.
- Tabs with form interaction or user edits.
- Memory Saver only (not urgent discards): sites with notification permission, and tabs that changed their title or favicon in the background.

**Without Memory Saver.** Chrome still discards tabs when the OS reports memory pressure (`UrgentPageDiscardingPolicy`), using the same protections ([CS urgent_page_discarding_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/urgent_page_discarding_policy.cc)).

**For pages.** Pages get no warning before a discard. After the reload, `document.wasDiscarded` is true. Pages should save state on `visibilitychange` ([Chrome for Developers](https://developer.chrome.com/blog/memory-and-energy-saver-mode)).

## 2. Tab groups: collapsed, closed, saved

**Collapsed groups are frozen, not discarded.** When a group collapses, Chrome adds a `kCollapsedGroup` freezing vote to each of its tabs, and removes it when the group expands ([CS browser_tab_strip_controller.cc @159](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/ui/views/tabs/browser_tab_strip_controller.cc)). On `main` this logic has moved to `TabFreezingVoteController` ([CS main](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/ui/tabs/tab_freezing_vote_controller.cc)). This used to be the `TabGroupsCollapseFreezing` flag, which was on by default by M110. In M159 it's unconditional ([CS ui_features.cc @110](https://chromium.googlesource.com/chromium/src/+/110.0.5481.177/chrome/browser/ui/ui_features.cc)). Google announced it in 2021 as "the tabs inside use less memory and CPU" ([Google blog, first-party but not a dev doc](https://blog.google/products/chrome/more-helpful-chrome-throughout-your-workday/)).

- **What freezing means.** "A frozen tab cannot execute tasks, including event handlers or timers. It is visible in the tab strip and **its content is loaded in memory**" ([tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs#property-Tab-frozen)). So collapsing mainly saves **CPU**. Memory savings are small; the 2021 blog's "less memory" claim isn't backed by any freezing doc.
- **When a tab can't be frozen.** A page isn't frozen while it's audible (or was in the last 5 min), loading, holding Web/IndexedDB locks, using WebRTC, capturing media, connected to USB/HID/serial/Bluetooth, has notification permission, is opted out, and a few other cases ([CS cannot_freeze_reason.cc main](https://chromium.googlesource.com/chromium/src/+/main/components/performance_manager/freezing/cannot_freeze_reason.cc)). Freezing also follows the discard opt-out list (`kFreezingFollowsDiscardOptOut`) ([CS features.cc main](https://chromium.googlesource.com/chromium/src/+/main/components/performance_manager/features.cc)).
- **Memory backstop.** Chrome discards a frozen page if its memory grows by 100 MB or more while frozen (`kDiscardFrozenBrowsingInstancesWithGrowingPMF`, on by default) ([CS features.cc @159](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/components/performance_manager/features.cc), [CS freezing_policy.cc main](https://chromium.googlesource.com/chromium/src/+/main/components/performance_manager/freezing/freezing_policy.cc)).
- **Discard timer.** The Memory Saver timer runs for **any** hidden tab ([CS memory_saver_mode_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/memory_saver_mode_policy.cc)). A collapsed group's tabs get no faster discard than any other background tab.
- **Native "focus mode" (experimental).** Chrome 159 has a `kTabGroupsFocusing` feature. When one group is focused, it freezes every unpinned tab outside it, which is basically this extension's model. It's `FEATURE_DISABLED_BY_DEFAULT` ([CS ui_features.cc @159](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/ui/ui_features.cc)). *Unconfirmed:* whether it's in a field trial or has a chrome://flags entry.

**Closed (saved) groups.** "A closed group isn't deleted and is saved in the bookmarks bar or in the menu. You can re-open a closed group again." ([Help](https://support.google.com/chrome/answer/2391819)). Closing a group closes its tabs, so they use no page memory; all that's left is the saved group entry. *Inferred, no doc says this outright.* Reopening loads the tabs again.

## 3. Extension APIs: `tabs.discard`, `autoDiscardable`, `discarded`, `frozen`

From [chrome.tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs):
- `tabs.discard(tabId?)` (Chrome 54+): "Discards a tab from memory. Discarded tabs are still visible on the tab strip and are reloaded when activated." With a `tabId`, it discards the tab "unless it is active or already discarded". Without one, it discards "the least important tab".
- `Tab.autoDiscardable` and `tabs.update({autoDiscardable})` (Chrome 54+): whether the browser may discard the tab on its own. `false` protects the tab from Memory Saver and urgent discards (`kExtensionProtected`) ([CS discard_eligibility_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/discard_eligibility_policy.cc)).
- `Tab.discarded` (54+), `Tab.frozen` (132+), and `Tab.lastAccessed` (121+). You can query these, e.g. `tabs.query({discarded: false})`.

**What extension discards skip.** `tabs.discard` calls the tab's `DiscardTab(EXTERNAL)` ([CS tabs_api.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/extensions/api/tabs/tabs_api.cc), [CS tab_list_bridge.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/ui/tabs/tab_list_bridge.cc)). For `EXTERNAL`, the eligibility check returns `kEligible` right away ("Always allow discards") ([CS discard_eligibility_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/discard_eligibility_policy.cc)). So an extension discard **ignores** pinned status, audio, form input, notifications, the user's exception list, and `autoDiscardable`. The extension has to do its own checks.

**Tradeoffs of discarding from the extension:**
- **Reload cost.** The page fully reloads when you activate the tab, so the network and CPU work happens at the moment you switch spaces ([tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs)).
- **Lost state.** JS state, unsaved input, media position, and WebSocket sessions are gone ("exactly as if the tab had been closed") ([Chrome for Developers](https://developer.chrome.com/blog/memory-and-energy-saver-mode)). Back/forward history, title, and favicon are kept ([CS tab_lifecycle_unit.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/resource_coordinator/tab_lifecycle_unit.cc)).
- **Tab IDs.** On desktop, `kWebContentsDiscard` is off, so a discard swaps in a new WebContents ([CS content_features.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/content/public/common/content_features.cc), [CS tab_lifecycle_unit.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/resource_coordinator/tab_lifecycle_unit.cc)), and the tabs event router sends `tabs.onReplaced` on swaps ([CS tabs_event_router.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/extensions/api/tabs/tabs_event_router.cc)). *Unconfirmed:* whether the tab ID actually changes on a discard. Either way, the last-used-tab map should handle `onReplaced`, because Memory Saver discards hit it too.
- **Overlap with Memory Saver.** None. They're separate paths, and a tab that's already discarded can't be discarded again. The extension only adds value by discarding **sooner** than Chrome's 2h minimum, or by discarding tabs Chrome protects.

## 4. Pinned tabs (Favorites)

- Never discarded automatically, by Memory Saver or under memory pressure. The source comment says "Pinning a tab is a strong signal the user wants to keep it" ([CS discard_eligibility_policy.cc](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/discard_eligibility_policy.cc), [Help](https://support.google.com/chrome/answer/12929150)).
- Pinned tabs can't be in a group, so they're never collapse-frozen. Focus mode also skips them (`!tab_->IsPinned()`) ([CS browser_tab_strip_controller.cc @159](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/ui/views/tabs/browser_tab_strip_controller.cc)).
- So every Favorite stays fully loaded the whole session. They're your biggest fixed memory cost, so keep the pinned set small. `tabs.discard` can still unload them manually.

## Recommendation

**Use Chrome's built-ins. Don't build discarding into the extension for v1.**

Turn these on in **both** profiles:
1. Settings > Performance > **Memory Saver: on**, mode **Maximum**. Hidden tabs are discarded after 2h ([CS](https://chromium.googlesource.com/chromium/src/+/159.0.8154.113/chrome/browser/performance_manager/policies/memory_saver_mode_policy.cc)).
2. Under **"Always keep these sites active"**, add only sites where losing state hurts and that aren't already protected (e.g. a web IDE or a long-running dashboard). Pinned and notification-permission sites are already protected.
3. Keep the pinned Favorites list short, since they're never discarded.

Without any extension code, the collapse-others behavior already gives you:
- Inactive spaces are frozen right away, which saves CPU.
- Frozen tabs that keep growing in memory are discarded.
- Memory Saver unloads anything hidden for 2h.

**When to build it:** only if memory is still a problem with the setup above. Then add an **opt-in** setting:
- **Rule:** discard a group's tabs **30 min after the group was collapsed** (configurable). Cancel if the group is re-entered first. Use `chrome.alarms`, since the service worker may be stopped.
- **Skip a tab if:** `active`, `pinned`, `audible`, `discarded`, `autoDiscardable === false`, or its URL matches a small allow-list in the extension. The extension can't read Chrome's exception list or see form state, so this list stands in for both.
- **Handle `tabs.onReplaced`** and keep the last-used-tab map keyed to the new ID.
- **Cost:** each re-entry into an old space reloads its tabs, which is slower and loses unsaved input in those tabs. Memory Saver protects form tabs; `tabs.discard` doesn't (see section 3). Gain: at most the gap between 30 min and 2h for collapsed spaces.
- **Don't** discard right when a group collapses. Switching spaces is frequent, and an immediate discard turns every switch into a full reload.
