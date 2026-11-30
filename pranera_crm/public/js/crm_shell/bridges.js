/**
 * What an iframe keeps to itself, carried across so a page behaves as part of CRM:
 *
 *  - a press inside the page is an outside press for CRM's open menus and panels, and a
 *    press on CRM is one for the page's own menus and dialogs;
 *  - Ctrl / Cmd + K pressed inside the page opens CRM's command palette;
 *  - CRM's theme goes to the page when it changes.
 *
 * All of it is attached from here, on each load of a frame (the pages are same-origin),
 * so a page needs no code of its own for it. dialogs.js does the same for the dialogs.
 */
(() => {
	const shell = window.PraneraShell;

	const bridges = (shell.bridges = {});

	/** Called on every load of a page's frame. */
	bridges.connect = (frame) => {
		let win, doc;
		try {
			win = frame.contentWindow;
			doc = frame.contentDocument;
		} catch {
			return; // left our origin (a login page elsewhere): nothing to bridge
		}
		if (!win || !doc?.documentElement) return;
		// the session ended and the frame was sent to the sign-in page: sign in as CRM, and
		// come back to this CRM page
		if (win.location.pathname === "/login") {
			const here = window.location.pathname + window.location.search + window.location.hash;
			window.location.assign(`/login?redirect-to=${encodeURIComponent(here)}`);
			return;
		}
		pressesToCrm(frame, win);
		shortcutsToCrm(win);
		copyTheme(doc);
		shell.dialogs.watch(frame, doc);
	};

	// ------------------------------------------------------------------------ //
	// Presses across the frame boundary
	// ------------------------------------------------------------------------ //

	const REPLAYED = {
		pointerdown: ["pointerdown", "mousedown"],
		pointerup: ["pointerup", "mouseup"],
		click: ["click"],
	};

	/** CRM's menus, the notifications panel and the mobile drawer close on an outside press. */
	function pressesToCrm(frame, win) {
		for (const [type, replayed] of Object.entries(REPLAYED)) {
			win.addEventListener(
				type,
				(event) => {
					const box = frame.getBoundingClientRect();
					for (const name of replayed) {
						const Replay = name.startsWith("pointer") ? PointerEvent : MouseEvent;
						frame.dispatchEvent(
							new Replay(name, {
								bubbles: true,
								cancelable: true,
								view: window,
								clientX: box.left + event.clientX,
								clientY: box.top + event.clientY,
								button: event.button,
								buttons: event.buttons,
							})
						);
					}
				},
				true
			);
		}
	}

	/** The page's menus, date pickers and dialogs close on a press anywhere on CRM. */
	function pressesToPages(event) {
		const panel = shell.host.panel;
		if (!panel || panel.hidden || panel.contains(event.target)) return;
		for (const frame of Object.values(shell.host.frames)) {
			if (frame.hidden) continue;
			try {
				const { PointerEvent: FramePointerEvent, document: doc } = frame.contentWindow;
				doc.documentElement.dispatchEvent(
					new FramePointerEvent("pointerdown", {
						bubbles: true,
						cancelable: true,
						view: frame.contentWindow,
						clientX: -1,
						clientY: -1,
					})
				);
			} catch {
				// the frame is loading, or left our origin
			}
		}
	}

	// ------------------------------------------------------------------------ //
	// CRM's keyboard shortcuts
	// ------------------------------------------------------------------------ //

	/** CRM listens on its own window, so the keys it knows are passed up: Ctrl / Cmd + K. */
	function shortcutsToCrm(win) {
		win.addEventListener("keydown", (event) => {
			const palette =
				(event.ctrlKey || event.metaKey) &&
				!event.altKey &&
				event.key.toLowerCase() === "k";
			if (!palette || event.defaultPrevented) return;
			event.preventDefault(); // or the browser takes Ctrl+K for its address bar
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: event.key,
					code: event.code,
					ctrlKey: event.ctrlKey,
					metaKey: event.metaKey,
					shiftKey: event.shiftKey,
					bubbles: true,
					cancelable: true,
				})
			);
		});
	}

	// ------------------------------------------------------------------------ //
	// Theme
	// ------------------------------------------------------------------------ //

	const THEME = "data-theme";

	function copyTheme(doc) {
		const theme = document.documentElement.getAttribute(THEME);
		if (theme && doc.documentElement.getAttribute(THEME) !== theme) {
			doc.documentElement.setAttribute(THEME, theme);
		}
	}

	function watchTheme() {
		new MutationObserver(() => {
			for (const frame of Object.values(shell.host.frames)) {
				try {
					copyTheme(frame.contentDocument);
				} catch {
					// not our origin any more
				}
			}
		}).observe(document.documentElement, { attributes: true, attributeFilter: [THEME] });
	}

	bridges.start = () => {
		document.addEventListener("pointerdown", pressesToPages, true);
		watchTheme();
	};
})();
