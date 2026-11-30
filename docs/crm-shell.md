# Pranera pages inside Frappe CRM

The Deal Dashboard and the Reports are pages of Frappe CRM. Each has a CRM address, an item in CRM's sidebar and a title in the browser tab. The `crm` app is not changed.

This page describes how that works, the rule that keeps CRM's menus and dialogs above the pages, and what to check after a CRM update.

## Addresses

| Page | Address |
|---|---|
| Deal Dashboard | `/crm/deal-dashboard`. The filters are in the query: `?preset=this_year&granularity=month&persons=A\|B&territory=South` |
| Reports | `/crm/pinned-reports` |
| One report | `/crm/pinned-reports?report=<report name>` |

A link from version 15.8.0 or earlier (`?pranera_panel=dashboard&pranera_q=...` on any CRM address) opens the same page at its new address.

## How it works

1. `pranera_crm/www/crm.html` includes CRM's own page and adds the scripts in `pranera_crm/public/js/crm_shell/`.
2. The scripts find CRM's router and add one route for each page. From then on, CRM's router owns the address, the history and the active route.
3. The page itself is this app's SPA (`/deal_wizard/dashboard`, `/deal_wizard/reports`) in an iframe. The iframe is in the content column of CRM's layout, where CRM puts its own pages.
4. The sidebar items are copies of CRM's Call Logs item, so they have CRM's markup and styles.

| File in `pranera_crm/public/js/crm_shell/` | Role |
|---|---|
| `core.js` | The pages, their routes, and `MARKUP`: every selector and class that depends on CRM's markup. |
| `host.js` | Puts the iframe in the content column. Sets the tab title and the favicon. Writes the dashboard's title in CRM's header bar. |
| `bridges.js` | Carries presses, Ctrl + K and the theme across the frame. See [What the frame needs help with](#what-the-frame-needs-help-with). |
| `dialogs.js` | Dims CRM behind a dialog of a page, and keeps that dialog clear of what CRM floats over the page. |
| `sidebar.js`, `tooltip.js` | The sidebar items, and their tooltip when the sidebar is collapsed. |
| `reports.js` | The Reports pages and the pinned reports in the sidebar. |
| `start.js` | Starts the rest and handles the messages from the pages. |

`pranera_crm/www/crm.py` lists the scripts in load order. In the SPA, `frontend/src/lib/embed.js` is the page's side of the messages.

## Layers: the rule

CRM's layout root is an isolated stacking context (the `isolate` class). CRM renders its menus, dialogs, tooltips and toasts in `<body>`, after the layout. They are thus above everything inside the layout.

The iframe is in the normal flow of the layout. It has no `position` and no `z-index`. Every CRM layer is above it, and the scripts do not need to know a z-index value of CRM.

Do not give `#pranera-panel` or its iframe a `position`, a `z-index`, a `transform`, or another property that starts a stacking context. If a CRM layer shows behind a page, find what took the page out of the layout.

Version 15.8.0 and earlier showed a page in a `position: fixed; z-index: 20` panel in `<body>`. That panel covered CRM's Settings dialog and its notifications panel.

## What the frame needs help with

An iframe keeps its events and its content to itself. `bridges.js` and `dialogs.js` carry these across:

- **Presses.** A press in the page closes CRM's open menus and panels. A press on CRM closes the page's menus and dialogs.
- **Ctrl + K.** With the focus in the page, it opens CRM's command palette.
- **Theme.** The page follows CRM's light and dark switch.
- **Dimming.** A dialog of the page dims only the page. The script dims the rest of CRM in the same color, with an element after CRM's app that has no `z-index`.
- **Floating cards.** A dialog of the page cannot be above what CRM floats over the page, such as the "Getting started" card. The script tells the page how much of it is covered, and the dialog moves clear. With less than 360 px of free width, the dialog stays in the middle, partly under the card.
- **Session end.** If the page lands on the sign-in page, all of CRM goes to sign in, and comes back to the same address.

## Behavior to know

- CRM keeps a page while the user is on other pages. Back, Forward and the sidebar item return to it with the same filters, scroll position and open list. The dashboard then reads its numbers again, behind the numbers on the screen.
- A filter change replaces the history entry. Another report adds one.
- On a phone, CRM has its menu button in the header bar. The Reports pages draw their own header in place of that bar, so they draw the menu button too.
- If the scripts cannot find CRM's router in 10 seconds, the sidebar items become plain links to the pages outside CRM (`/deal_wizard/dashboard`).
- If CRM's layout has no place for a page in 8 seconds, the page opens outside CRM.

## Tests

- `yarn test` in `frontend/` runs `tests/shell.test.js`. It loads the scripts with a real `vue-router` and a small stand-in for the browser page. It covers the routes, the tab title, the messages, and the rule that no style of the host starts a stacking context.
- `frontend/tests/e2e/shell-qa.cjs` drives a real browser against a running site. It checks each CRM menu, dialog, panel, tooltip and toast above the pages, in light and dark mode, on a desktop and a phone. It writes one screenshot for each check. It needs `puppeteer-core` and the session cookie of a CRM user:

```bash
NODE_PATH=<folder with puppeteer-core>/node_modules \
SHELL_QA_BASE=http://my.site:8000 SHELL_QA_SID=<sid cookie> \
node tests/e2e/shell-qa.cjs            # or: ... shell-qa.cjs layers,routing
```

The browser checks only read. One check stops a profile save in the browser to raise a CRM toast. That save does not reach the server.

## After a CRM or frappe-ui update

1. Run `shell-qa.cjs`.
2. If the sidebar items, the header title or the tooltip do not show, compare `MARKUP` in `core.js` with CRM's rendered markup and correct it. CRM keeps working while they do not show.

## Add a page

Call `shell.addPage({...})` with a route, a title and the two functions that map a CRM route to a place in the SPA and back. `reports.js` is an example. Add the script to `SCRIPTS` in `pranera_crm/www/crm.py`, before `crm_shell/start`.

## Limits

- The scripts read CRM's router from `#app.__vue_app__`, which Vue sets on the app's root element. It is not a public API of CRM.
- While CRM's floating card is open, it covers that part of the page, as it covers a CRM page. A menu or a toast of the page in that corner is under the card.
- A better long-term option is a hook in CRM for extra routes and sidebar items. If CRM gets one, use it and remove the `/crm` page override.
