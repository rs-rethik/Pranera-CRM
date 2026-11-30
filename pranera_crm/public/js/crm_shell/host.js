/**
 * Where a page shows: an iframe in the content column of CRM's layout, in normal flow.
 *
 * The layout root is an isolated stacking context (CRM's `isolate` class) and CRM's menus,
 * dialogs, tooltips and toasts are portalled to <body>, above it. A page inside the layout
 * is below all of them without knowing any of their z-index values. So the host element
 * has no `position`, no `z-index` and nothing else that makes a stacking context: do not
 * add one to "fix" a layering problem, find what took the page out of the layout instead.
 */
(() => {
	const shell = window.PraneraShell;
	const { MARKUP } = shell;

	const PANEL_ID = "pranera-panel";

	// Flow only. tests/shell.test.js fails if a rule here starts a stacking context.
	shell.HOST_CSS = `
#${PANEL_ID} { flex: 1 1 0%; min-height: 0; display: flex; }
#${PANEL_ID}[hidden] { display: none; }
#${PANEL_ID} > iframe { flex: 1 1 0%; min-width: 0; width: 100%; border: 0; }
#${PANEL_ID} > iframe[hidden] { display: none; }
/* A page that draws its own header takes the place of CRM's header bar. On a phone the bar
   holds CRM's menu button, which such a page draws itself: the bar goes. On a wide screen
   the bar is empty then, and stays, without its line: CRM shows a call in progress from it. */
html[data-pranera-header="own"] :has(> ${MARKUP.headerSlot}:not(:first-child)) { display: none; }
html[data-pranera-header="own"] :has(> ${MARKUP.headerSlot}:first-child) { border-bottom-width: 0; }
`;

	let column = null; // the layout's content column
	let panel = null;
	let current = null; // the key of the page that shows
	const frames = {}; // page key -> iframe
	const state = {}; // page key -> { ready, location: where its SPA is, or is going }

	const host = (shell.host = {
		frames,
		state,
		get current() {
			return current;
		},
		get panel() {
			return panel;
		},
	});

	/** The routed placeholder mounted: its parent is where CRM puts a page. */
	host.attach = (parent) => {
		if (parent && parent !== column) column = parent;
	};

	/** Shows the page of this route, or hides ours when the route is one of CRM's. */
	host.sync = (route) => {
		const page = shell.pageOf(route);
		if (!page) return hide();
		const place = findColumn();
		if (!place) return false; // no layout on this route (CRM's setup page): nothing to show in
		ensurePanel(place);
		const location = page.toFrame(route);
		// kept while the user was on another page, and shown again where it was left
		const back =
			current !== page.key &&
			!!state[page.key]?.ready &&
			shell.sameLocation(state[page.key].location, location);
		const frame = ensureFrame(page, location);
		for (const other of Object.values(frames)) other.hidden = other !== frame;
		frame.title = page.title(route);
		panel.hidden = false;
		current = page.key;
		showHeader(page, route);
		setPageMeta(page, route);
		// its numbers may be old by now: the page decides whether to read them again
		if (back) tell(page.key, { type: "pranera:shown" });
		return true;
	};

	function hide() {
		if (panel) panel.hidden = true;
		current = null;
		removeHeader();
		delete document.documentElement.dataset.praneraPage;
		delete document.documentElement.dataset.praneraHeader;
		rememberFavicon();
		return false;
	}

	function findColumn() {
		if (column?.isConnected) return column;
		const slot = document.querySelector(MARKUP.headerSlot);
		column = slot?.parentElement?.parentElement || null;
		return column;
	}

	function ensurePanel(place) {
		if (panel?.isConnected && panel.parentElement === place) return;
		if (panel) {
			// the layout was rendered again (a new session, the setup page and back): the frames
			// went with the old one
			for (const key of Object.keys(frames)) delete frames[key];
			for (const key of Object.keys(state)) delete state[key];
		}
		panel = document.createElement("div");
		panel.id = PANEL_ID;
		panel.dataset.pranera = "panel";
		panel.hidden = true;
		place.append(panel);
	}

	function ensureFrame(page, location) {
		let frame = frames[page.key];
		if (!frame) {
			frame = document.createElement("iframe");
			frame.dataset.pranera = "frame";
			frame.dataset.praneraPage = page.key;
			// read by the page itself (lib/embed.js): whether CRM's header bar carries its title,
			// and whether a page with its own header must draw CRM's menu button in it
			frame.dataset.praneraHeader = page.nativeHeader ? "native" : "own";
			if (host.menuButton()) frame.dataset.praneraMenu = "1";
			frame.src = shell.frameUrl(location);
			frame.addEventListener("load", () => shell.bridges?.connect(frame));
			frames[page.key] = frame;
			state[page.key] = { ready: false, location };
			panel.append(frame);
		} else if (!shell.sameLocation(state[page.key].location, location)) {
			navigate(page.key, location);
		}
		return frame;
	}

	/** Moves a page's SPA without a reload, and without a history entry of its own. */
	function navigate(key, location) {
		state[key].location = location;
		if (state[key].ready) {
			tell(key, { type: "pranera:navigate", path: location.path, query: location.query });
		} else {
			// still loading: replace(), because setting src again would add a history entry
			frames[key].contentWindow.location.replace(shell.frameUrl(location));
		}
	}

	function tell(key, message) {
		frames[key].contentWindow.postMessage(message, window.location.origin);
	}

	/** The CRM route for where a page's SPA is now: the page as the user left it. */
	host.routeOf = (page) => {
		const location = state[page.key]?.location;
		const target = location ? page.toRoute(location) : null;
		return shell.routeTo(page, target?.query);
	};

	/** The page's SPA started: from now it takes "pranera:navigate". */
	host.onReady = (key) => {
		if (state[key]) state[key].ready = true;
	};

	/** The page's SPA moved (a filter, another report): remember where it is. */
	host.onFrameMoved = (key, location) => {
		if (state[key]) state[key].location = location;
	};

	host.keyOf = (source) =>
		Object.keys(frames).find((key) => frames[key].contentWindow === source) || null;

	// ------------------------------------------------------------------------ //
	// CRM's header bar: the title of a page that has no header of its own
	// ------------------------------------------------------------------------ //

	function showHeader(page, route) {
		document.documentElement.dataset.praneraPage = page.key;
		document.documentElement.dataset.praneraHeader = page.nativeHeader ? "native" : "own";
		if (!page.nativeHeader) return removeHeader();
		const slot = document.querySelector(MARKUP.headerSlot);
		if (!slot) return;
		let header = slot.querySelector('[data-pranera="header"]');
		if (!header) {
			header = buildHeader();
			slot.append(header);
		}
		const title = header.querySelector('[data-pranera="title"]');
		title.textContent = page.title(route);
		title.href = shell.hrefFor?.(shell.routeTo(page)) || "#";
	}

	function buildHeader() {
		const header = document.createElement("header");
		header.dataset.pranera = "header";
		header.className = MARKUP.header;
		header.innerHTML = `<div class="${MARKUP.headerGroup}"><div class="flex items-center"><a data-pranera="title" aria-current="page" class="${MARKUP.headerCrumb}"></a></div></div><div class="${MARKUP.headerGroup}"></div>`;
		// the current crumb of a CRM page is a link to the page itself: so is this one
		header.querySelector("a").addEventListener("click", (event) => {
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
			event.preventDefault();
		});
		return header;
	}

	/** CRM's menu button: its mobile layout has one in the header bar, before the slot. */
	host.menuButton = () => {
		const slot = document.querySelector(MARKUP.headerSlot);
		return slot?.previousElementSibling?.querySelector("button") || null;
	};

	function removeHeader() {
		document.querySelector(`${MARKUP.headerSlot} [data-pranera="header"]`)?.remove();
	}

	// ------------------------------------------------------------------------ //
	// Tab title and favicon, as CRM's pages set them (frappe-ui usePageMeta)
	// ------------------------------------------------------------------------ //

	let plainFavicon = null;

	function setPageMeta(page, route) {
		document.title = page.title(route);
		// A list view with an emoji icon puts the emoji in the favicon, and every CRM page
		// puts the brand's icon back. So does this one.
		const link = document.querySelector('link[rel="icon"]');
		if (link?.href.startsWith("data:") && plainFavicon) link.href = plainFavicon;
	}

	function rememberFavicon() {
		const href = document.querySelector('link[rel="icon"]')?.href;
		if (href && !href.startsWith("data:")) plainFavicon = href;
	}

	host.start = () => {
		rememberFavicon();
		const style = document.createElement("style");
		style.dataset.pranera = "host-style";
		style.textContent = shell.HOST_CSS;
		document.head.append(style);
	};
})();
