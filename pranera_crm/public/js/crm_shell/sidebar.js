/**
 * Our pages in CRM's sidebar: items made from a copy of one of CRM's own items, so they
 * follow its markup, its collapsed state and its theme. Each is a real link to the page's
 * route, so a middle click or Ctrl + click opens it in a new tab, as CRM's items do.
 */
(() => {
	const shell = window.PraneraShell;
	const { MARKUP } = shell;

	const sidebar = (shell.sidebar = {
		// functions that return more entries after the pages' own items (the pinned reports)
		extras: [],
	});

	let activeKey = null;
	// collapsing animates the sidebar's width after its classes change, so the section
	// is rebuilt once the width settles
	const widthWatch = new ResizeObserver(() => sidebar.render());

	/**
	 * An entry: { kind: "item" | "label", key, label, icon, to (a route), hint, resume }.
	 * A label starts a group; collapsed, where a label has no room, it shows as an item.
	 * `resume` gives the route a plain click goes to instead of `to`, which stays the link.
	 */
	function entries() {
		const own = shell.pages
			.filter((page) => page.sidebar)
			.map((page) => ({
				kind: "item",
				key: page.key,
				label: page.sidebar.label(),
				icon: page.sidebar.icon,
				to: shell.routeTo(page),
				// CRM keeps the page while the user is elsewhere: back to it as it was left
				resume: page.resumes ? () => shell.host.routeOf(page) : null,
			}));
		return [...own, ...sidebar.extras.flatMap((extra) => extra())];
	}

	/** The entry of the page that shows; a page can name one of its own (a pinned report). */
	sidebar.setActive = (route) => {
		const page = shell.pageOf(route);
		activeKey = page ? page.activeKey?.(route) || page.key : null;
		for (const item of document.querySelectorAll('[data-pranera="item"]')) {
			setItemActive(item, item.dataset.key === activeKey);
		}
	};

	/** Puts the section in every rendered sidebar (the desktop one, the mobile drawer). */
	sidebar.render = () => {
		const list = entries();
		for (const link of document.querySelectorAll(MARKUP.anchorLink)) {
			const bar = link.closest(MARKUP.sidebar);
			const refItem = link.closest(MARKUP.item);
			// only the main links section, not a pinned / public Call Logs view
			if (!bar || !refItem || link.closest("nav") !== bar.querySelector("nav")) continue;
			const box = refItem.closest(MARKUP.scrollBox);
			if (!box) continue;
			widthWatch.observe(bar);

			// Collapsing the sidebar changes the classes of CRM's items, so the section is
			// rebuilt whenever they, or the entries, differ from what it was built from.
			const collapsed = isCollapsed(bar);
			const signature = [
				itemSignature(refItem),
				collapsed,
				JSON.stringify(list.map((entry) => [entry.kind, entry.key, entry.label])),
			].join("#");
			const existing = box.querySelector('[data-pranera="section"]');
			if (existing?.dataset.signature === signature) continue;
			existing?.remove();
			box.append(buildSection(refItem, list, collapsed, signature));
		}
	};

	function isCollapsed(bar) {
		return bar.getBoundingClientRect().width < MARKUP.collapsedWidth;
	}

	function itemSignature(item) {
		const link = item.querySelector("a");
		return [link?.className, link?.lastElementChild?.className].join("|");
	}

	function buildSection(refItem, list, collapsed, signature) {
		const section = document.createElement("div");
		section.dataset.pranera = "section";
		section.dataset.signature = signature;
		let nav = null;
		const startNav = (classes) => {
			nav = document.createElement("nav");
			nav.className = classes;
			section.append(nav);
		};
		for (const entry of list) {
			if (entry.kind === "label") {
				section.append(collapsed ? buildDivider() : buildLabel(entry));
				startNav("flex flex-col gap-1");
				if (!collapsed) continue;
			}
			if (!nav) startNav("mt-1 flex flex-col gap-1");
			nav.append(buildItem(refItem, entry, collapsed));
		}
		return section;
	}

	// no room for a label: a divider keeps the group apart
	function buildDivider() {
		const divider = document.createElement("div");
		divider.className = "mx-2 mb-1 mt-3 border-t border-outline-gray-1";
		return divider;
	}

	function buildLabel(entry) {
		const label = document.createElement("a");
		label.dataset.pranera = "label";
		label.className =
			"relative mb-1 mt-4 flex h-7 select-none items-center rounded pl-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3";
		label.title = entry.hint || entry.label;
		label.innerHTML =
			'<span class="truncate text-xs font-medium text-ink-gray-5"></span>' +
			`<span class="ml-auto pr-2 text-ink-gray-5">${entry.labelIcon || ""}</span>`;
		label.firstElementChild.textContent = entry.label;
		makeLink(label, entry);
		return label;
	}

	function buildItem(refItem, entry, collapsed) {
		const item = refItem.cloneNode(true);
		item.removeAttribute("id");
		item.dataset.pranera = "item";
		item.dataset.key = entry.key;

		const link = item.querySelector("a");
		for (const attr of ["aria-current", "accesskey", "aria-describedby"])
			link.removeAttribute(attr);
		link.setAttribute("aria-label", entry.label);
		makeLink(link, entry);

		const icon = link.querySelector(MARKUP.iconSlot);
		if (icon) {
			icon.removeAttribute("aria-describedby");
			icon.innerHTML = entry.icon;
		}
		const label = link.lastElementChild?.querySelector(MARKUP.labelText);
		if (label) label.textContent = entry.label;
		item.querySelector(MARKUP.suffix)?.replaceChildren();
		// collapsed, CRM names an item in a tooltip beside it
		if (collapsed) shell.tooltip?.attach(link, entry.label);

		setItemActive(item, entry.key === activeKey);
		return item;
	}

	/** A plain click goes through CRM's router; any other click is the browser's own. */
	function makeLink(link, entry) {
		link.href = shell.hrefFor(entry.to);
		link.addEventListener("click", (event) => {
			const plain =
				event.button === 0 &&
				!event.metaKey &&
				!event.ctrlKey &&
				!event.shiftKey &&
				!event.altKey;
			if (!plain || event.defaultPrevented || !shell.go) return;
			event.preventDefault();
			shell.go(entry.resume?.() || entry.to);
		});
	}

	function setItemActive(item, active) {
		item.dataset.state = active ? "active" : "inactive";
		item.classList.remove(...MARKUP.activeClasses, ...MARKUP.inactiveClasses);
		item.classList.add(...(active ? MARKUP.activeClasses : MARKUP.inactiveClasses));
		const link = item.querySelector("a");
		if (active) link?.setAttribute("aria-current", "page");
		else link?.removeAttribute("aria-current");
	}

	/** CRM renders (and re-renders) its sidebar after this script runs. */
	sidebar.start = () => {
		let scheduled = false;
		new MutationObserver(() => {
			if (scheduled) return;
			scheduled = true;
			requestAnimationFrame(() => {
				scheduled = false;
				sidebar.render();
			});
		}).observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["class"],
		});
		sidebar.render();
	};
})();
