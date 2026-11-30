/**
 * The tooltip that names one of our items while CRM's sidebar is collapsed to icons.
 * CRM's own items get one from frappe-ui; this is the same bubble, in the same layer,
 * beside the item.
 */
(() => {
	const shell = window.PraneraShell;
	const { MARKUP } = shell;

	const DELAY = 500;
	const GAP = 8;
	let bubble = null;
	let timer = null;

	const tooltip = (shell.tooltip = {});

	tooltip.attach = (anchor, text) => {
		const show = () => {
			clearTimeout(timer);
			timer = setTimeout(() => place(anchor, text), DELAY);
		};
		anchor.addEventListener("mouseenter", show);
		anchor.addEventListener(
			"focus",
			() => anchor.matches(":focus-visible") && place(anchor, text)
		);
		for (const type of ["mouseleave", "blur", "click"])
			anchor.addEventListener(type, tooltip.hide);
	};

	tooltip.hide = () => {
		clearTimeout(timer);
		bubble?.remove();
		bubble = null;
	};

	function place(link, text) {
		tooltip.hide();
		if (!link.isConnected) return;
		// frappe-ui hangs the tooltip of a collapsed item on its icon, not on the whole row
		const anchor = link.querySelector(MARKUP.iconSlot) || link;
		bubble = document.createElement("div");
		bubble.dataset.pranera = "tooltip";
		bubble.setAttribute("role", "tooltip");
		// fixed like frappe-ui's own; its layer comes from frappe-ui's class, not a number here
		bubble.className = MARKUP.tooltipLayer;
		bubble.style.cssText = "position: fixed; pointer-events: none;";
		bubble.innerHTML = `<div class="${MARKUP.tooltip}"></div>`;
		bubble.firstElementChild.textContent = text;
		document.body.append(bubble);
		const box = anchor.getBoundingClientRect();
		const own = bubble.getBoundingClientRect();
		bubble.style.left = `${Math.round(box.right + GAP)}px`;
		bubble.style.top = `${Math.round(box.top + (box.height - own.height) / 2)}px`;
	}
})();
