/**
 * The Reports in CRM's sidebar: a "Reports" label that opens the page where reports are
 * added and removed, and one item per report the user pinned. Both are one route,
 * /crm/pinned-reports, with the report in its query.
 */
(() => {
	const shell = window.PraneraShell;

	const PINS_API = "/api/method/pranera_crm.report.get_pinned_reports";
	const HUB_KEY = "reports";
	const itemKey = (report) => `report:${report}`;

	// lucide "file-text", and the pencil beside the label
	const FILE_ICON = `<svg ${shell.ICON_ATTRS}><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>`;
	const EDIT_ICON = `<svg ${shell.ICON_ATTRS.replace(
		"text-ink-gray-7",
		"text-ink-gray-5"
	)}><path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/></svg>`;

	const page = {
		key: HUB_KEY,
		route: { name: "Pranera Reports", path: "/pinned-reports" },
		title: (route) => route.query?.report || shell.t("Reports"),
		// the report pages keep their own header: it holds their filters and actions
		nativeHeader: false,
		toFrame: (route) => ({
			path: route.query?.report
				? `/reports/${encodeURIComponent(route.query.report)}`
				: "/reports",
			query: {},
		}),
		toRoute: (frame) => {
			const match = /^\/reports(?:\/([^/]+))?\/?$/.exec(frame.path);
			if (!match) return null;
			return { query: match[1] ? { report: decodeURIComponent(match[1]) } : {} };
		},
		// opening a report from the list is a step Back returns from
		mirrors: "push",
		legacy: (panel) => {
			if (panel === HUB_KEY) return { query: {} };
			if (panel.startsWith("report:") && panel.length > 7) {
				return { query: { report: panel.slice(7) } };
			}
			return null;
		},
		activeKey: (route) => (route.query?.report ? itemKey(route.query.report) : HUB_KEY),
	};
	shell.addPage(page);

	let pins = [];

	shell.sidebar.extras.push(() => [
		{
			kind: "label",
			key: HUB_KEY,
			label: shell.t("Reports"),
			hint: shell.t("Add or remove reports"),
			icon: FILE_ICON,
			labelIcon: EDIT_ICON,
			to: shell.routeTo(page),
		},
		...pins.map((pin) => ({
			kind: "item",
			key: itemKey(pin.report),
			label: pin.title || pin.report,
			icon: FILE_ICON,
			to: shell.routeTo(page, { report: pin.report }),
		})),
	]);

	shell.reports = {
		/** Reads the user's pinned reports again (the reports page says when they change). */
		async reload() {
			try {
				const res = await fetch(PINS_API, {
					credentials: "same-origin",
					headers: { Accept: "application/json" },
				});
				pins = res.ok ? (await res.json()).message || [] : [];
			} catch {
				return; // offline: keep what is shown
			}
			shell.sidebar.render();
		},
	};
})();
