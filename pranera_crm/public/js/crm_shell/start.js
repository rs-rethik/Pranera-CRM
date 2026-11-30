/**
 * Starts the shell: adds the pages to CRM's router, then follows its routes.
 * Loaded last, after the modules it wires together.
 */
(() => {
	const shell = window.PraneraShell;

	const ROUTER_WAIT_MS = 10000;
	const POLL_MS = 50;
	// how long a page of ours may stay without a place to show in before it opens on its own
	const NO_PLACE_MS = 8000;
	let noPlace = null;

	function start(router) {
		shell.router = router;
		shell.hrefFor = (to) => router.resolve(to).href;
		shell.go = (to) => router.push(to).catch(() => {});

		shell.host.start();
		shell.bridges.start();
		shell.dialogs.start();
		window.addEventListener("message", onMessage);
		shell.connectRouter(router, {
			onRoute: sync,
			// the route's placeholder mounted: CRM's layout is there, with a place for the page
			onMounted: (parent) => {
				shell.host.attach(parent);
				sync(router.currentRoute.value);
			},
		});
		shell.sidebar.start();
		shell.reports?.reload();
	}

	function sync(route) {
		const page = shell.pageOf(route);
		const shown = shell.host.sync(route);
		clearTimeout(noPlace);
		// CRM renders its layout a moment after the first route (the route's placeholder then
		// calls back here). If no place for the page ever comes, CRM's markup changed: the page
		// still opens, on its own.
		if (page && !shown) noPlace = setTimeout(() => openAlone(page, route), NO_PLACE_MS);
		shell.dialogs.sync();
		shell.tooltip.hide();
		shell.sidebar.setActive(route);
	}

	function openAlone(page, route) {
		if (shell.pageOf(shell.router.currentRoute.value) !== page || shell.host.current) return;
		window.location.assign(shell.frameUrl(page.toFrame(route), { embed: false }));
	}

	/**
	 * CRM's router could not be reached (its markup changed): the items still show, as
	 * plain links to the pages on their own, outside CRM.
	 */
	function startWithoutRouter() {
		shell.hrefFor = (to) => {
			const page = shell.pages.find((candidate) => candidate.route.name === to.name);
			return page
				? shell.frameUrl(page.toFrame({ query: to.query || {} }), { embed: false })
				: "#";
		};
		shell.sidebar.start();
		shell.reports?.reload();
	}

	// ------------------------------------------------------------------------ //
	// Messages from our pages (same origin, and only from a frame the host made)
	// ------------------------------------------------------------------------ //

	const onPageMessage = {
		"pranera:ready": (page) => shell.host.onReady(page.key),

		// The page's SPA moved: a filter changed, another report opened.
		"pranera:panel-route": (page, data) => {
			if (typeof data.path !== "string") return;
			// builds before the pages were routes sent the path alone: then the query is unknown
			const queryKnown = data.query && typeof data.query === "object";
			if (!queryKnown && page.mirrors === "replace") return;
			follow(page, { path: data.path, query: queryKnown ? data.query : {} });
		},

		// builds before the pages were routes sent the dashboard's filters on their own
		"pranera:panel-query": (page, data) => {
			const known = shell.host.state[page.key]?.location;
			if (known && data.query && typeof data.query === "object") {
				follow(page, { path: known.path, query: data.query });
			}
		},

		// a record in a list: open it in CRM
		"pranera:open-crm": (page, data) => {
			const base = shell.router.options?.history?.base || "/crm";
			if (typeof data.path === "string" && data.path.startsWith(`${base}/`)) {
				shell.router.push(data.path.slice(base.length));
			}
		},

		// CRM's menu button, drawn by a page whose own header is in place of CRM's header bar
		"pranera:open-menu": () => shell.host.menuButton()?.click(),

		"pranera:pins-changed": () => shell.reports?.reload(),
	};

	function onMessage(event) {
		if (event.origin !== window.location.origin) return;
		const data = typeof event.data === "string" ? { type: event.data } : event.data;
		const handler = onPageMessage[data?.type];
		const key = shell.host.keyOf(event.source);
		const page = shell.pages.find((candidate) => candidate.key === key);
		if (handler && page) handler(page, data);
	}

	/** Puts where a page's SPA went into CRM's own route, so the link and Back follow it. */
	function follow(page, location) {
		shell.host.onFrameMoved(page.key, location);
		const current = shell.router.currentRoute.value;
		if (shell.pageOf(current) !== page) return; // it moved while another page shows
		const target = page.toRoute(location);
		if (!target || shell.sameQuery(current.query, target.query)) return;
		const to = shell.routeTo(page, target.query);
		if (page.mirrors === "push") shell.router.push(to);
		else shell.router.replace(to);
	}

	function waitForRouter(since = Date.now()) {
		const router = shell.findRouter();
		if (router) return start(router);
		if (Date.now() - since > ROUTER_WAIT_MS) return startWithoutRouter();
		setTimeout(() => waitForRouter(since), POLL_MS);
	}

	waitForRouter();
})();
