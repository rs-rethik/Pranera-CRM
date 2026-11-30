/**
 * Pranera's pages inside Frappe CRM's shell (pranera_crm/public/js/crm_shell), loaded as
 * CRM's page loads them into a fake page with a real vue-router. A real browser on CRM's
 * real markup is e2e/shell-qa.cjs.
 */
import fs from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ORIGIN, SHELL_DIR, addLayout, loadShell, shellModules } from './helpers/fakePage'

const DASHBOARD = 'Pranera Deal Dashboard'
const REPORTS = 'Pranera Reports'
const hasReports = shellModules().includes('reports')

const PAGE = { render: () => null }

/** CRM's router, with the routes that matter here, at CRM's base. */
function crmRouter() {
	return createRouter({
		history: createMemoryHistory('/crm'),
		routes: [
			{ path: '/', name: 'Home', redirect: '/deals/view/list' },
			{ path: '/leads/view/:viewType?', name: 'Leads', component: PAGE },
			{ path: '/deals/view/:viewType?', name: 'Deals', component: PAGE },
			{ path: '/deals/:dealId', name: 'Deal', component: PAGE },
			// what a path CRM does not know resolves to, ours included until the shell adds them
			{ path: '/:invalidpath', name: 'Invalid Page', component: PAGE },
		],
	})
}

const settled = () => new Promise((resolve) => setTimeout(resolve))

/** CRM opened at `url`: its router finished the first navigation, then the shell loaded. */
async function openCrm(url = '/crm/deals/view/list', options = {}) {
	const router = crmRouter()
	await router.push(url.replace(/^\/crm/, ''))
	const page = loadShell({ url, router, ...options })
	await settled()
	return { router, ...page }
}

async function go(router, to) {
	await router.push(to)
	await settled()
}

function back(router) {
	return new Promise((resolve) => {
		const stop = router.afterEach(() => {
			stop()
			setTimeout(resolve)
		})
		router.back()
	})
}

const route = (router) => router.currentRoute.value
const frameOf = (document, key) =>
	document.querySelector(`#pranera-panel iframe[data-pranera-page="${key}"]`)
const column = (document) => document.querySelector('#app-header').parentElement.parentElement

/** A message from a page of ours, as the browser delivers it. */
function fromPage(window, frame, data) {
	window.receive({ origin: ORIGIN, source: frame.contentWindow, data })
	return settled()
}

afterEach(() => vi.useRealTimers())

// -------------------------------------------------------------------------- //
// Layers: the page is in the flow of CRM's layout
// -------------------------------------------------------------------------- //

/** { selector: [property, ...] } of a style sheet. */
function rules(css) {
	const found = {}
	for (const [, selector, body] of css
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		found[selector.trim()] = body
			.split(';')
			.map((declaration) => declaration.split(':')[0].trim())
			.filter(Boolean)
	}
	return found
}

// what starts a stacking context, or takes an element out of the flow
const LAYERING = [
	'position',
	'z-index',
	'inset',
	'top',
	'right',
	'bottom',
	'left',
	'float',
	'transform',
	'translate',
	'scale',
	'rotate',
	'filter',
	'backdrop-filter',
	'opacity',
	'isolation',
	'mix-blend-mode',
	'will-change',
	'contain',
	'container-type',
	'perspective',
	'clip-path',
	'mask',
	'mask-image',
]

describe('the place of a page in CRM', () => {
	it('gives the page and its frame no rule that starts a stacking context', async () => {
		const { shell } = await openCrm()
		const host = rules(shell.HOST_CSS)
		const own = Object.keys(host).filter((selector) => selector.startsWith('#pranera-panel'))
		expect(own.length).toBeGreaterThan(1)
		for (const selector of own) {
			expect(host[selector].filter((property) => LAYERING.includes(property))).toEqual([])
		}
	})

	it('uses no z-index, in a style sheet or in code', async () => {
		const { shell } = await openCrm()
		for (const css of [shell.HOST_CSS, shell.DIALOG_CSS]) {
			expect(Object.values(rules(css)).flat()).not.toContain('z-index')
		}
		for (const name of fs.readdirSync(SHELL_DIR)) {
			const code = fs.readFileSync(`${SHELL_DIR}/${name}`, 'utf8')
			expect(code, name).not.toMatch(/z-index\s*:|zIndex/)
			// the one layer class is frappe-ui's own, for a tooltip that is frappe-ui's bubble
			const layerClasses = code.match(/["'\s]z-(\d+|\[[^\]]+\])/g) || []
			expect(
				layerClasses.map((found) => found.slice(1)),
				name
			).toEqual(name === 'core.js' ? [shell.MARKUP.tooltipLayer] : [])
		}
	})

	it('puts the page in the content column, after what CRM has there, with no style of its own', async () => {
		const { router, document } = await openCrm()
		await go(router, '/deal-dashboard')
		const panel = document.querySelector('#pranera-panel')
		const frame = frameOf(document, 'dashboard')
		expect(panel.parentElement).toBe(column(document))
		expect(column(document).children.at(-1)).toBe(panel)
		for (const element of [panel, frame]) {
			expect(element.hasAttribute('style')).toBe(false)
			expect(element.hasAttribute('class')).toBe(false)
			expect(element.style).toEqual({})
		}
		expect(panel.hidden).toBe(false)
	})

	it('hides the page on a CRM route and shows the same frame again on the way back', async () => {
		const { router, document, window } = await openCrm()
		await go(router, '/deal-dashboard')
		const frame = frameOf(document, 'dashboard')
		await fromPage(window, frame, { type: 'pranera:ready' })
		await go(router, '/leads/view/list')
		expect(document.querySelector('#pranera-panel').hidden).toBe(true)
		expect(document.querySelector('#app-header [data-pranera="header"]')).toBeNull()
		await back(router)
		expect(document.querySelector('#pranera-panel').hidden).toBe(false)
		// the frame was kept: its filters, its scroll position and an open list are as they were
		expect(frameOf(document, 'dashboard')).toBe(frame)
		expect(document.querySelectorAll('#pranera-panel iframe')).toHaveLength(1)
		// and it is told that it shows again, once, so it can read its numbers again
		expect(frame.contentWindow.messages).toEqual([{ type: 'pranera:shown' }])
		expect(frame.contentWindow.replaced).toEqual([])
	})

	it('returns to the dashboard as the user left it, from its sidebar item', async () => {
		const { router, document, window, shell } = await openCrm('/crm/deal-dashboard')
		const dashboard = shell.pages.find((page) => page.key === 'dashboard')
		expect(shell.host.routeOf(dashboard)).toEqual({ name: DASHBOARD, query: {} })

		await fromPage(window, frameOf(document, 'dashboard'), {
			type: 'pranera:panel-route',
			path: '/dashboard',
			query: { preset: 'this_year', persons: 'Kaviya Demo|Vinoth Demo' },
		})
		await go(router, '/leads/view/list')
		expect(shell.host.routeOf(dashboard)).toEqual({
			name: DASHBOARD,
			query: { preset: 'this_year', persons: 'Kaviya Demo|Vinoth Demo' },
		})
		expect(dashboard.resumes).toBe(true)
	})

	it('keeps a dialog of the page clear of what CRM floats over the page', async () => {
		const { shell } = await openCrm()
		const page = { left: 240, top: 43, right: 1366, bottom: 651 }
		const clear = { top: 0, right: 0, bottom: 0, left: 0 }
		const { coveredEdges } = shell.dialogs
		expect(coveredEdges(page, [])).toEqual(clear)
		// CRM's help card, docked on the right for most of the height
		expect(coveredEdges(page, [{ left: 1026, top: 62, right: 1346, bottom: 631 }])).toEqual({
			...clear,
			right: 340,
		})
		// the same card minimized: a bar in the bottom right corner
		expect(coveredEdges(page, [{ left: 1026, top: 593, right: 1346, bottom: 651 }])).toEqual({
			...clear,
			bottom: 58,
		})
		// a narrow window: no room is left beside the card, so the dialog is not moved
		const narrow = { left: 240, top: 43, right: 768, bottom: 651 }
		expect(coveredEdges(narrow, [{ left: 428, top: 62, right: 748, bottom: 631 }])).toEqual(
			clear
		)
	})

	it('loads every module of the folder, core first and start last', () => {
		const files = fs.readdirSync(SHELL_DIR).map((name) => name.replace(/\.js$/, ''))
		expect([...shellModules()].sort()).toEqual(files.sort())
		expect(shellModules()[0]).toBe('core')
		expect(shellModules().at(-1)).toBe('start')
	})
})

// -------------------------------------------------------------------------- //
// Routes
// -------------------------------------------------------------------------- //

describe('the routes of the pages', () => {
	it('resolves a direct link again once the routes exist', async () => {
		const router = crmRouter()
		await router.push('/deal-dashboard?preset=this_year&granularity=year')
		expect(route(router).name).toBe('Invalid Page')

		const { document } = loadShell({
			url: '/crm/deal-dashboard?preset=this_year&granularity=year',
			router,
		})
		await settled()
		expect(route(router).name).toBe(DASHBOARD)
		expect(route(router).query).toEqual({ preset: 'this_year', granularity: 'year' })
		expect(frameOf(document, 'dashboard').src).toBe(
			'/deal_wizard/dashboard?embed=1&preset=this_year&granularity=year'
		)
	})

	it('never arrives at the invalid page when CRM is still on its first navigation', async () => {
		const router = crmRouter()
		const waiting = []
		// CRM's own guard waits for the session before every navigation
		router.beforeEach(() => new Promise((resolve) => waiting.push(resolve)))
		const arrived = []
		router.afterEach((to, from, failure) => !failure && arrived.push(to.name))

		router.push('/deal-dashboard').catch(() => {})
		await settled()
		loadShell({ url: '/crm/deal-dashboard', router })
		await settled()
		while (waiting.length) {
			waiting.shift()()
			await settled()
		}
		expect(arrived).toEqual([DASHBOARD])
	})

	it('sends a link from before the pages were routes to the page, without a history entry', async () => {
		const { router } = await openCrm('/crm/leads/view/list')
		await go(router, '/deals/view/list?pranera_panel=dashboard&pranera_q=preset%3Dthis_year')
		expect(route(router).fullPath).toBe('/deal-dashboard?preset=this_year')
		await back(router)
		expect(route(router).name).toBe('Leads')
	})

	it('opens such a link on a first load too', async () => {
		const { router } = await openCrm(
			'/crm/deals/view/list?pranera_panel=dashboard&pranera_q=preset%3Dthis_year'
		)
		expect(route(router).fullPath).toBe('/deal-dashboard?preset=this_year')
	})

	it('leaves a CRM route alone', async () => {
		const { router, document } = await openCrm('/crm/deals/view/list?pranera_panel=')
		expect(route(router).name).toBe('Deals')
		expect(document.querySelector('#pranera-panel')).toBeNull()
	})

	it.runIf(hasReports)('maps a report to its own address and back', async () => {
		const { router, document, shell } = await openCrm(
			'/crm/deals/view/list?pranera_panel=report:Deals by Status'
		)
		expect(route(router).name).toBe(REPORTS)
		expect(route(router).query).toEqual({ report: 'Deals by Status' })
		expect(frameOf(document, 'reports').src).toBe(
			'/deal_wizard/reports/Deals%20by%20Status?embed=1'
		)

		const page = shell.pageOf(route(router))
		expect(page.toRoute({ path: '/reports/Deals%20by%20Status', query: {} })).toEqual({
			query: { report: 'Deals by Status' },
		})
		expect(page.toRoute({ path: '/reports', query: {} })).toEqual({ query: {} })
		expect(page.toRoute({ path: '/dashboard', query: {} })).toBeNull()
		expect(page.activeKey(route(router))).toBe('report:Deals by Status')
	})

	it('compares places whatever the order of the filters or the encoding of the path', async () => {
		const { shell } = await openCrm()
		const a = {
			path: '/reports/Deals%20by%20Status',
			query: { preset: 'this_year', persons: 'A|B' },
		}
		const b = {
			path: '/reports/Deals by Status',
			query: { persons: 'A|B', preset: 'this_year', territory: '' },
		}
		expect(shell.sameLocation(a, b)).toBe(true)
		expect(shell.sameLocation(a, { ...b, query: { preset: 'today' } })).toBe(false)
		expect(
			shell.frameUrl(
				{ path: '/dashboard', query: { embed: '0', preset: 'today' } },
				{ embed: false }
			)
		).toBe('/deal_wizard/dashboard?preset=today')
	})
})

// -------------------------------------------------------------------------- //
// The tab title
// -------------------------------------------------------------------------- //

/** Every title the shell writes; CRM's own pages write theirs when they mount. */
function watchTitle(document) {
	const written = []
	let title = document.title
	Object.defineProperty(document, 'title', {
		get: () => title,
		set: (value) => {
			title = value
			written.push(value)
		},
	})
	return written
}

describe('the tab title', () => {
	it('names the tab on the dashboard, and leaves it to CRM on CRM pages', async () => {
		const { router, document } = await openCrm('/crm/deals/view/list')
		const written = watchTitle(document)

		await go(router, '/deal-dashboard')
		expect(document.title).toBe('Deal Dashboard')

		written.length = 0
		await go(router, '/leads/view/list')
		expect(written).toEqual([])

		await back(router)
		expect(document.title).toBe('Deal Dashboard')
	})

	it('names the tab after a hard refresh on the dashboard address', async () => {
		const { document } = await openCrm('/crm/deal-dashboard?preset=this_year')
		expect(document.title).toBe('Deal Dashboard')
	})

	it('keeps the title when a filter changes the address', async () => {
		const { router, document, window } = await openCrm('/crm/deal-dashboard')
		await fromPage(window, frameOf(document, 'dashboard'), {
			type: 'pranera:panel-route',
			path: '/dashboard',
			query: { granularity: 'month' },
		})
		expect(route(router).fullPath).toBe('/deal-dashboard?granularity=month')
		expect(document.title).toBe('Deal Dashboard')
	})

	it.runIf(hasReports)('names the tab after the report', async () => {
		const { router, document } = await openCrm('/crm/pinned-reports')
		expect(document.title).toBe('Reports')
		await go(router, { name: REPORTS, query: { report: 'Deals by Status' } })
		expect(document.title).toBe('Deals by Status')
	})

	it("puts CRM's icon back when the page before had an emoji as its icon", async () => {
		const { router, document } = await openCrm('/crm/deals/view/list')
		const icon = document.querySelector('link[rel="icon"]')
		const plain = icon.href
		icon.href = 'data:image/svg+xml,<svg></svg>' // a list view with an emoji
		await go(router, '/deal-dashboard')
		expect(icon.href).toBe(plain)
	})

	it("writes the title in CRM's header bar, as the current crumb of a CRM page", async () => {
		const { router, document, shell } = await openCrm()
		await go(router, '/deal-dashboard')
		const header = document.querySelector('#app-header [data-pranera="header"]')
		const title = header.querySelector('[data-pranera="title"]')
		expect(header.className).toBe(shell.MARKUP.header)
		expect(title.textContent).toBe('Deal Dashboard')
		expect(title.getAttribute('aria-current')).toBe('page')
		expect(title.href).toBe('/crm/deal-dashboard')
		expect(document.documentElement.dataset.praneraHeader).toBe('native')
	})
})

// -------------------------------------------------------------------------- //
// Messages from a page
// -------------------------------------------------------------------------- //

describe("a page and CRM's address", () => {
	it('puts a filter in the address without a history entry', async () => {
		const { router, document, window } = await openCrm('/crm/leads/view/list')
		await go(router, '/deals/view/list')
		await go(router, '/deal-dashboard')
		const frame = frameOf(document, 'dashboard')

		await fromPage(window, frame, {
			type: 'pranera:panel-route',
			path: '/dashboard',
			query: { granularity: 'month', embed: '1' },
		})
		expect(route(router).fullPath).toBe('/deal-dashboard?granularity=month')
		// the page is where it said it is: it is not sent there again
		expect(frame.contentWindow.messages).toEqual([])
		expect(frame.contentWindow.replaced).toEqual([])

		await back(router)
		expect(route(router).name).toBe('Deals')
	})

	it("moves the page when CRM's address changes, without a reload once the page runs", async () => {
		const { router, document, window } = await openCrm('/crm/deal-dashboard')
		const frame = frameOf(document, 'dashboard')

		await go(router, '/deal-dashboard?preset=this_year')
		expect(frame.contentWindow.replaced).toEqual([
			'/deal_wizard/dashboard?embed=1&preset=this_year',
		])

		await fromPage(window, frame, { type: 'pranera:ready' })
		await go(router, '/deal-dashboard?preset=today')
		expect(frame.contentWindow.messages).toEqual([
			{ type: 'pranera:navigate', path: '/dashboard', query: { preset: 'today' } },
		])
		expect(frameOf(document, 'dashboard')).toBe(frame)
	})

	it.runIf(hasReports)('adds a history entry when another report opens', async () => {
		const { router, document, window } = await openCrm('/crm/deals/view/list')
		await go(router, '/pinned-reports')
		await fromPage(window, frameOf(document, 'reports'), {
			type: 'pranera:panel-route',
			path: '/reports/Deals%20by%20Status',
			query: {},
		})
		expect(route(router).query).toEqual({ report: 'Deals by Status' })
		await back(router)
		expect(route(router).fullPath).toBe('/pinned-reports')
	})

	it('opens a record of a list in CRM, and nothing outside CRM', async () => {
		const { router, document, window } = await openCrm('/crm/deal-dashboard')
		const frame = frameOf(document, 'dashboard')
		for (const path of [
			'https://elsewhere.test/crm/deals/X',
			'/app/user',
			'/crmx/deals/X',
			42,
		]) {
			await fromPage(window, frame, { type: 'pranera:open-crm', path })
			expect(route(router).name, String(path)).toBe(DASHBOARD)
		}
		await fromPage(window, frame, {
			type: 'pranera:open-crm',
			path: '/crm/deals/CRM-DEAL-2026-00027',
		})
		expect(route(router).name).toBe('Deal')
		expect(route(router).params.dealId).toBe('CRM-DEAL-2026-00027')
	})

	it('listens only to its own pages, on its own origin', async () => {
		const { router, document, window } = await openCrm('/crm/deal-dashboard')
		const frame = frameOf(document, 'dashboard')
		const open = { type: 'pranera:open-crm', path: '/crm/deals/CRM-DEAL-2026-00027' }

		window.receive({
			origin: 'http://elsewhere.test',
			source: frame.contentWindow,
			data: open,
		})
		window.receive({ origin: ORIGIN, source: {}, data: open })
		window.receive({ origin: ORIGIN, source: frame.contentWindow, data: { type: 'unknown' } })
		window.receive({ origin: ORIGIN, source: frame.contentWindow, data: null })
		await settled()
		expect(route(router).name).toBe(DASHBOARD)
	})

	it.runIf(hasReports)("opens CRM's menu from a page that draws its own header", async () => {
		const phone = await openCrm('/crm/pinned-reports', { layout: 'mobile' })
		const frame = frameOf(phone.document, 'reports')
		// the page reads this to draw CRM's menu button in its own header
		expect(frame.dataset.praneraMenu).toBe('1')
		const slot = phone.document.querySelector('#app-header')
		const button = slot.previousElementSibling.children[0]
		let pressed = 0
		button.addEventListener('click', () => pressed++)
		await fromPage(phone.window, frame, { type: 'pranera:open-menu' })
		expect(pressed).toBe(1)

		// a wide screen has the sidebar instead: no button to draw, nothing to press
		const wide = await openCrm('/crm/pinned-reports')
		const wideFrame = frameOf(wide.document, 'reports')
		expect(wideFrame.dataset.praneraMenu).toBeUndefined()
		await fromPage(wide.window, wideFrame, { type: 'pranera:open-menu' })
	})

	it('follows a page built before the pages were routes', async () => {
		const { router, document, window } = await openCrm('/crm/deal-dashboard')
		const frame = frameOf(document, 'dashboard')
		// such a build sent its place without its filters, and the filters on their own
		await fromPage(window, frame, { type: 'pranera:panel-route', path: '/dashboard' })
		expect(route(router).fullPath).toBe('/deal-dashboard')
		await fromPage(window, frame, { type: 'pranera:panel-query', query: { preset: 'today' } })
		expect(route(router).fullPath).toBe('/deal-dashboard?preset=today')
	})
})

// -------------------------------------------------------------------------- //
// When CRM is not as expected
// -------------------------------------------------------------------------- //

describe('a CRM the shell does not know', () => {
	it("shows the page once CRM's layout is there", async () => {
		vi.useFakeTimers()
		const router = crmRouter()
		await router.push('/deal-dashboard')
		const { document, window } = loadShell({
			url: '/crm/deal-dashboard',
			router,
			layout: null,
		})
		await vi.advanceTimersByTimeAsync(100)
		expect(route(router).name).toBe(DASHBOARD)
		expect(document.querySelector('#pranera-panel')).toBeNull()

		// CRM renders its layout, and in it the route's component
		const place = addLayout(document)
		const placeholder = router.getRoutes().find((record) => record.name === DASHBOARD)
			.components.default
		placeholder.mounted.call({ $el: { parentElement: place } })
		expect(document.querySelector('#pranera-panel').parentElement).toBe(place)
		expect(document.title).toBe('Deal Dashboard')

		await vi.advanceTimersByTimeAsync(60000)
		expect(window.location.assigned).toEqual([])
	})

	it('opens the page on its own when CRM never gives it a place', async () => {
		vi.useFakeTimers()
		const router = crmRouter()
		await router.push('/deal-dashboard?preset=this_year')
		const { window } = loadShell({
			url: '/crm/deal-dashboard?preset=this_year',
			router,
			layout: null,
		})
		await vi.advanceTimersByTimeAsync(7000)
		expect(window.location.assigned).toEqual([])
		await vi.advanceTimersByTimeAsync(2000)
		expect(window.location.assigned).toEqual(['/deal_wizard/dashboard?preset=this_year'])
	})

	it("links to the pages on their own when CRM's router cannot be reached", async () => {
		vi.useFakeTimers()
		const { shell } = loadShell({ url: '/crm/deals/view/list' })
		expect(shell.hrefFor).toBeUndefined()
		await vi.advanceTimersByTimeAsync(11000)
		const dashboard = shell.pages.find((page) => page.key === 'dashboard')
		expect(shell.hrefFor(shell.routeTo(dashboard, { preset: 'this_year' }))).toBe(
			'/deal_wizard/dashboard?preset=this_year'
		)
		expect(shell.go).toBeUndefined()
	})
})
