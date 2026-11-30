/**
 * This SPA as a page of Frappe CRM. The shell scripts (pranera_crm/public/js/crm_shell)
 * show it in an iframe in CRM's content column, and CRM's route says where it is.
 */

const frame = (() => {
	try {
		return typeof window === 'undefined' ? null : window.frameElement
	} catch {
		return null // a frame of another origin
	}
})()

const flag =
	typeof window !== 'undefined' &&
	new URLSearchParams(window.location.search).get('embed') === '1'

/** Shown inside CRM. */
export const embedded = !!frame || flag

/** CRM's own header bar carries the page's title, so the page draws no header. */
export const nativeHeader = frame?.dataset?.praneraHeader === 'native'

/**
 * CRM is in its mobile layout, where its menu button is in the header bar. A page that
 * draws its own header in place of that bar draws the button too (ShellMenuButton).
 */
export const crmMenu = frame?.dataset?.praneraMenu === '1'

/** A message to the shell; nothing happens when the page is open on its own. */
export function toShell(message) {
	if (typeof window === 'undefined' || window.parent === window) return
	window.parent.postMessage(message, window.location.origin)
}

/** Runs `handler` for the shell's messages of one type, until the returned function is called. */
export function onShellMessage(type, handler) {
	const listener = (event) => {
		const fromShell = event.origin === window.location.origin && event.source === window.parent
		if (fromShell && event.data?.type === type) handler(event.data)
	}
	window.addEventListener('message', listener)
	return () => window.removeEventListener('message', listener)
}

/** CRM's own address, for a sign-in that comes back to the same CRM page. */
export function shellPath() {
	try {
		const { pathname, search, hash } = window.parent.location
		return pathname + search + hash
	} catch {
		return '/crm'
	}
}
