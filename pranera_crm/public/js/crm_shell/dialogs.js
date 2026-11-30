/**
 * A dialog of a page, seen from CRM.
 *
 * A dialog in the page's iframe dims the page only, and cannot be drawn above anything
 * outside the iframe. So:
 *
 *  - the same dimming is drawn over the rest of CRM (the sidebar and the header bar), as
 *    CRM's own dialogs do;
 *  - what CRM floats over the page (its help card) is dimmed too, and the page is told how
 *    much of it is covered, so that the dialog keeps clear of it.
 */
(() => {
	const shell = window.PraneraShell;
	const { MARKUP } = shell;

	// The backdrop is a dialog's dimming, in the place a dialog's dimming goes: fixed, right
	// after CRM's app, without a z-index. CRM's own dialogs and menus come later in <body>
	// (or carry a z-index), so they stay above it.
	shell.DIALOG_CSS = `
[data-pranera="backdrop"] { position: fixed; inset: 0; opacity: 0; pointer-events: none; transition: opacity 150ms ease-in; }
[data-pranera="backdrop"][data-open] { opacity: 1; pointer-events: auto; transition: opacity 100ms ease-out; }
`;

	const dialogs = (shell.dialogs = {});

	let backdrop = null;
	let dimmedFrame = null;
	const reshape = new ResizeObserver(() => shapeBackdrop());
	const dialogChecks = new WeakMap(); // frame -> looks for an open dialog in its page

	/** Called on every load of a page's frame: follows the dialogs of its page. */
	dialogs.watch = (frame, doc) => {
		const check = () => {
			const overlay = doc.querySelector(MARKUP.dialogOverlay);
			const open = !!overlay && overlay.dataset.state !== "closed" && isShown(frame);
			if (open) dim(frame, doc.defaultView.getComputedStyle(overlay).backgroundColor);
			else if (dimmedFrame === frame) undim();
		};
		dialogChecks.set(frame, check);
		new doc.defaultView.MutationObserver(check).observe(doc.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["data-state"],
		});
		check();
	};

	const isShown = (frame) => !frame.hidden && !shell.host.panel?.hidden;

	function dim(frame, color) {
		if (!backdrop) {
			backdrop = document.createElement("div");
			backdrop.dataset.pranera = "backdrop";
			backdrop.setAttribute("aria-hidden", "true");
			document.querySelector(MARKUP.app)?.after(backdrop);
		}
		dimmedFrame = frame;
		backdrop.style.backgroundColor = color;
		reshape.observe(frame);
		shapeBackdrop();
		backdrop.dataset.open = "";
	}

	function undim() {
		dimmedFrame = null;
		reshape.disconnect();
		if (backdrop) delete backdrop.dataset.open;
	}

	/**
	 * Everything but the page: the page's own dialog dims that part. What CRM floats over
	 * the page (its "Getting started" card, a call window) is not under that dialog, so
	 * those parts are dimmed here too. evenodd: a box inside the page's box is filled again.
	 */
	function shapeBackdrop() {
		if (!backdrop || !dimmedFrame) return;
		const page = dimmedFrame.getBoundingClientRect();
		const floaters = floatersOver(page);
		const box = ({ left, top, right, bottom }) => {
			const [l, t, r, b] = [left, top, right, bottom].map(Math.round);
			return `M${l} ${t}H${r}V${b}H${l}Z`;
		};
		const whole = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
		const path = [whole, page, ...floaters].map(box).join("");
		backdrop.style.clipPath = `path(evenodd, "${path}")`;
		tellCovered(dimmedFrame, dialogs.coveredEdges(page, floaters));
	}

	const EDGES = ["top", "right", "bottom", "left"];
	// a dialog needs this much room; with less, it stays where it is, partly under the floater
	const MIN_ROOM = { width: 360, height: 240 };

	/**
	 * How far in from each edge of the page a dialog must stay to be clear of `boxes`.
	 * Keeping clear of a box costs the strip between it and one edge: the cheapest is taken.
	 */
	dialogs.coveredEdges = (page, boxes) => {
		const width = page.right - page.left;
		const height = page.bottom - page.top;
		const covered = { top: 0, right: 0, bottom: 0, left: 0 };
		for (const box of boxes) {
			const depth = {
				top: box.bottom - page.top,
				right: page.right - box.left,
				bottom: page.bottom - box.top,
				left: box.right - page.left,
			};
			const cost = (edge) =>
				depth[edge] * (edge === "top" || edge === "bottom" ? width : height);
			const edge = EDGES.reduce((best, candidate) =>
				cost(candidate) < cost(best) ? candidate : best
			);
			covered[edge] = Math.max(covered[edge], Math.ceil(depth[edge]));
		}
		const fits =
			width - covered.left - covered.right >= MIN_ROOM.width &&
			height - covered.top - covered.bottom >= MIN_ROOM.height;
		return fits ? covered : { top: 0, right: 0, bottom: 0, left: 0 };
	};

	/** The page's style sheet moves its dialogs by these (frontend/src/index.css). */
	function tellCovered(frame, covered) {
		const style = frame.contentDocument?.documentElement?.style;
		for (const edge of EDGES)
			style?.setProperty(`--crm-covered-${edge}`, `${covered[edge]}px`);
	}

	// An element over this much of the page is not a card that floats over it. Dimming its
	// box would dim the page's dialog too, so it is left alone.
	const WHOLE_PAGE = 0.9;

	/** The parts of the page's box that a floating element of CRM's layout covers. */
	function floatersOver(page) {
		const layout = dimmedFrame.closest(".isolate") || document.querySelector(MARKUP.app);
		const panel = shell.host.panel;
		const pageArea = (page.right - page.left) * (page.bottom - page.top);
		const floaters = [];
		const boxes = [];
		for (const el of layout?.querySelectorAll("*") || []) {
			if (panel.contains(el) || floaters.some((floater) => floater.contains(el))) continue;
			const style = getComputedStyle(el);
			const floats = style.position === "fixed" || style.position === "absolute";
			if (!floats || style.visibility === "hidden" || style.opacity === "0") continue;
			const own = el.getBoundingClientRect();
			const over = {
				left: Math.max(own.left, page.left),
				top: Math.max(own.top, page.top),
				right: Math.min(own.right, page.right),
				bottom: Math.min(own.bottom, page.bottom),
			};
			const width = over.right - over.left;
			const height = over.bottom - over.top;
			if (width < 1 || height < 1 || width * height >= WHOLE_PAGE * pageArea) continue;
			floaters.push(el);
			boxes.push(over);
		}
		return boxes;
	}

	/**
	 * The route changed. A page that is no longer shown cannot keep CRM dimmed, and a page
	 * that shows again with its dialog still open dims CRM again.
	 */
	dialogs.sync = () => {
		for (const frame of Object.values(shell.host.frames)) dialogChecks.get(frame)?.();
	};

	dialogs.start = () => {
		const style = document.createElement("style");
		style.dataset.pranera = "dialog-style";
		style.textContent = shell.DIALOG_CSS;
		document.head.append(style);
		window.addEventListener("resize", shapeBackdrop);
	};
})();
