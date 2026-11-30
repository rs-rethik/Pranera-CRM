/**
 * Pranera's pages inside Frappe CRM's own shell: the Deal Dashboard (and the Reports).
 *
 * Loaded on every /crm page by pranera_crm/www/crm.html, which includes CRM's page
 * unchanged. Nothing in the crm app is modified.
 *
 * Each page is a real route of CRM's own router, added at run time (core.js). CRM then
 * treats it as any page: its history, its sidebar state, its mobile drawer. The page
 * itself is this app's SPA (/deal_wizard/...) in an iframe that host.js puts where CRM
 * puts a page: in the layout's content column, in normal flow. It has no position and
 * no z-index, so every menu, dialog, tooltip and toast of CRM is above it, as above a
 * native page. bridges.js carries the few things an iframe swallows (outside clicks,
 * Ctrl+K, the theme), dialogs.js dims CRM behind a dialog of a page, and sidebar.js adds
 * the sidebar items.
 *
 * What depends on CRM's rendered markup is in MARKUP below. If a CRM or frappe-ui update
 * changes it, the items or the header do not show and CRM keeps working; MARKUP is what
 * to fix. frontend/tests/e2e/shell-qa.cjs checks all of it against a running site.
 */
(() => {
	const shell = (window.PraneraShell = window.PraneraShell || {});

	shell.SPA_BASE = "/deal_wizard";

	shell.MARKUP = {
		// CRM's Vue app: its router is where the pages are added
		app: "#app",
		// LayoutHeader teleports a page's header here; its parent is the header bar, and
		// the bar's parent is the content column, where a page goes
		headerSlot: "#app-header",
		// LayoutHeader's own classes, and those of the current crumb of ViewBreadcrumbs
		header: "flex h-10.5 items-center justify-between py-[7px] sm:pl-5 pl-2",
		headerGroup: "flex items-center gap-2",
		headerCrumb:
			"px-0.5 py-1 text-lg-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3 text-ink-gray-7",
		sidebar: '[data-slot="sidebar"]',
		item: '[data-slot="sidebar-item"]',
		// the template for our items; the section goes at the end of this item's scroll box
		anchorLink: 'a[href^="/crm/call-logs"]',
		scrollBox: ".overflow-y-auto",
		iconSlot: "span.grid",
		labelText: ".truncate",
		suffix: '[data-slot="sidebar-item-suffix"]',
		// frappe-ui SidebarItem's active / inactive row classes
		activeClasses: ["bg-surface-elevation-3", "text-ink-gray-8", "shadow-sm"],
		inactiveClasses: ["text-ink-gray-6", "hover:bg-surface-gray-2"],
		// below this width the sidebar is collapsed to icons
		collapsedWidth: 100,
		// frappe-ui Tooltip: the layer its content sits in, and its bubble
		tooltipLayer: "z-[100]",
		tooltip: "rounded rounded-4 bg-surface-gray-10 px-2 py-1 text-xs text-ink-base shadow-xl",
		// frappe-ui Dialog's dimming layer, looked for inside our own pages
		dialogOverlay: ".dialog-overlay",
	};

	shell.t = (text) => window.translated_messages?.[text] || text;

	// ------------------------------------------------------------------------ //
	// Pages
	// ------------------------------------------------------------------------ //

	/**
	 * A page: {
	 *   key,
	 *   route: { name, path },           the route added to CRM's router (one path segment:
	 *                                    CRM's catch-all holds such a path until we add ours)
	 *   title(route),                    the browser tab title
	 *   nativeHeader,                    true: the title goes in CRM's header bar and the page
	 *                                    draws none; false: the page draws its own, CRM's is hidden
	 *   toFrame(route) -> { path, query }    where the SPA is for a CRM route
	 *   toRoute(frame) -> { query } | null   the CRM route for a place in the SPA
	 *   mirrors,                         "replace": the page's changes replace the history entry
	 *                                    (filters); "push": they add one (another report)
	 *   resumes,                         true: its sidebar item returns to the page as the user
	 *                                    left it (its filters), not to its plain address
	 *   legacy(panel, query) -> { query } | null   links from before the pages were routes
	 * }
	 */
	shell.pages = [];
	shell.addPage = (page) => shell.pages.push(page);

	shell.pageOf = (route) =>
		shell.pages.find((page) => page.key === route?.meta?.pranera) || null;

	shell.routeTo = (page, query = {}) => ({ name: page.route.name, query });

	// The SPA's own flags, which are not part of a page's place
	const FRAME_FLAGS = ["embed"];

	/** The same place: the same path and the same query, whatever the order of its keys. */
	shell.sameLocation = (a, b) =>
		!!a &&
		!!b &&
		pathKey(a.path) === pathKey(b.path) &&
		queryKey(a.query) === queryKey(b.query);

	// "/reports/Deals%20by%20Status" and "/reports/Deals by Status" are one place
	function pathKey(path = "") {
		try {
			return decodeURIComponent(path);
		} catch {
			return path;
		}
	}

	shell.sameQuery = (a, b) => queryKey(a) === queryKey(b);

	function queryKey(query = {}) {
		const set = (key) => query[key] !== undefined && query[key] !== null && query[key] !== "";
		return JSON.stringify(
			Object.keys(query)
				.filter((key) => set(key) && !FRAME_FLAGS.includes(key))
				.sort()
				.map((key) => [key, String(query[key])])
		);
	}

	/** The SPA's URL for a place; `embed: false` is the page on its own, outside CRM. */
	shell.frameUrl = (location, { embed = true } = {}) => {
		const params = new URLSearchParams(embed ? { embed: "1" } : {});
		for (const [key, value] of Object.entries(location.query || {})) {
			if (!FRAME_FLAGS.includes(key) && value !== undefined && value !== null) {
				params.set(key, value);
			}
		}
		const query = params.toString();
		return `${shell.SPA_BASE}${location.path}${query ? `?${query}` : ""}`;
	};

	shell.withoutFlags = (query = {}) =>
		Object.fromEntries(Object.entries(query).filter(([key]) => !FRAME_FLAGS.includes(key)));

	// Before the pages were routes, an open page was a parameter on any CRM URL:
	// ?pranera_panel=dashboard&pranera_q=<its filters>. Such links still open the page.
	const LEGACY_PANEL = "pranera_panel";
	const LEGACY_QUERY = "pranera_q";

	shell.legacyTarget = (query = {}) => {
		const panel = query[LEGACY_PANEL];
		if (typeof panel !== "string" || !panel) return null;
		const old = Object.fromEntries(new URLSearchParams(String(query[LEGACY_QUERY] || "")));
		for (const page of shell.pages) {
			const target = page.legacy?.(panel, old);
			if (target) return shell.routeTo(page, target.query);
		}
		return null;
	};

	// ------------------------------------------------------------------------ //
	// CRM's router
	// ------------------------------------------------------------------------ //

	shell.findRouter = () => {
		const app = document.querySelector(shell.MARKUP.app)?.__vue_app__;
		return app?.config?.globalProperties?.$router || null;
	};

	/**
	 * Adds the pages to CRM's router. The route's component renders nothing: the page is
	 * the iframe host.js keeps in the content column. It only tells where that column is.
	 */
	shell.addRoutes = (router, onMounted) => {
		const placeholder = {
			name: "PraneraPage",
			render: () => null,
			mounted() {
				onMounted?.(this.$el?.parentElement || null);
			},
		};
		for (const page of shell.pages) {
			if (router.hasRoute(page.route.name)) continue;
			router.addRoute({
				path: page.route.path,
				name: page.route.name,
				component: placeholder,
				// viewKey: CRM keys its router-view by it, so a change of filters in the
				// query does not re-create the page
				meta: { pranera: page.key, viewKey: `pranera:${page.key}` },
			});
		}
	};

	/**
	 * Adds the pages and reports every route CRM arrives at to `onRoute`.
	 *
	 * A link from before the pages were routes is sent on to the page's own address. And the
	 * address bar may ask for one of our pages: CRM started resolving it before the routes
	 * existed (to its "invalid page"), so it is resolved again.
	 */
	shell.connectRouter = (router, { onRoute, onMounted, location = window.location }) => {
		const deliver = (route) => {
			const legacy = shell.legacyTarget(route.query);
			if (legacy) return void router.replace(legacy);
			onRoute(route);
		};
		shell.addRoutes(router, onMounted);
		router.afterEach((to, from, failure) => {
			if (!failure) deliver(to);
		});
		const asked = router.resolve(shell.currentFullPath(router, location));
		const legacy = shell.legacyTarget(asked.query);
		if (legacy) return router.replace(legacy);
		if (shell.pageOf(asked)) return router.replace(asked.fullPath);
		deliver(router.currentRoute.value);
	};

	/** The address bar as a location CRM's router understands (without its /crm base). */
	shell.currentFullPath = (router, location = window.location) => {
		const base = router.options?.history?.base || "";
		const path =
			base && location.pathname.startsWith(base)
				? location.pathname.slice(base.length) || "/"
				: location.pathname;
		return path + location.search + location.hash;
	};

	// ------------------------------------------------------------------------ //
	// The Deal Dashboard
	// ------------------------------------------------------------------------ //

	// lucide "chart-column", drawn like CRM's own sidebar icons
	shell.ICON_ATTRS =
		'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="size-4 text-ink-gray-7" aria-hidden="true"';
	const CHART_ICON = `<svg ${shell.ICON_ATTRS}><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>`;

	shell.addPage({
		key: "dashboard",
		route: { name: "Pranera Deal Dashboard", path: "/deal-dashboard" },
		title: () => shell.t("Deal Dashboard"),
		nativeHeader: true,
		// the filters are the query, on both sides
		toFrame: (route) => ({ path: "/dashboard", query: shell.withoutFlags(route.query) }),
		toRoute: (frame) =>
			frame.path === "/dashboard" ? { query: shell.withoutFlags(frame.query) } : null,
		mirrors: "replace",
		resumes: true,
		legacy: (panel, query) => (panel === "dashboard" ? { query } : null),
		sidebar: { label: () => shell.t("Deal Dashboard"), icon: CHART_ICON },
	});
})();
