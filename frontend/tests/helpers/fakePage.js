/**
 * The few parts of a browser page that the CRM shell (pranera_crm/public/js/crm_shell)
 * touches, for tests that run in node. It is enough to load the shell and follow a route.
 * What the shell does in a real browser, on CRM's real markup, is checked by e2e/shell-qa.cjs.
 */
import fs from 'node:fs'
import path from 'node:path'

export const SHELL_DIR = path.resolve(
	import.meta.dirname,
	'../../../pranera_crm/public/js/crm_shell'
)

export const ORIGIN = 'http://crm.test'

// dataset.praneraPage is the attribute data-pranera-page
const dataName = (key) =>
	`data-${String(key).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`

// properties that are attributes in a real DOM, so selectors and the tests can read them
const REFLECTED = {
	id: 'id',
	className: 'class',
	href: 'href',
	rel: 'rel',
	src: 'src',
	title: 'title',
}

export class FakeElement {
	constructor(tagName) {
		this.tagName = tagName.toUpperCase()
		this.attributes = new Map()
		this.children = []
		this.parentElement = null
		this.listeners = {}
		this.style = {}
		this.textContent = ''
		this.dataset = new Proxy(this.attributes, {
			get: (attributes, key) =>
				typeof key === 'string' ? attributes.get(dataName(key)) : undefined,
			set: (attributes, key, value) => !!attributes.set(dataName(key), String(value)),
			deleteProperty: (attributes, key) => attributes.delete(dataName(key)) || true,
			has: (attributes, key) => attributes.has(dataName(key)),
		})
		if (this.tagName === 'IFRAME') {
			// what the host uses of a frame's window, recorded for the tests
			this.contentWindow = { messages: [], replaced: [] }
			this.contentWindow.postMessage = (message) => this.contentWindow.messages.push(message)
			this.contentWindow.location = {
				replace: (url) => this.contentWindow.replaced.push(url),
			}
		}
	}

	getAttribute(name) {
		return this.attributes.has(name) ? this.attributes.get(name) : null
	}
	setAttribute(name, value) {
		this.attributes.set(name, String(value))
	}
	removeAttribute(name) {
		this.attributes.delete(name)
	}
	hasAttribute(name) {
		return this.attributes.has(name)
	}

	get hidden() {
		return this.attributes.has('hidden')
	}
	set hidden(value) {
		if (value) this.attributes.set('hidden', '')
		else this.attributes.delete('hidden')
	}

	append(...nodes) {
		for (const node of nodes) {
			node.remove()
			node.parentElement = this
			this.children.push(node)
		}
	}
	remove() {
		const siblings = this.parentElement?.children
		if (siblings) siblings.splice(siblings.indexOf(this), 1)
		this.parentElement = null
	}
	get isConnected() {
		for (let node = this; node; node = node.parentElement) if (node.isRoot) return true
		return false
	}
	contains(other) {
		for (let node = other; node; node = node.parentElement) if (node === this) return true
		return false
	}

	// Tags only, each with its attributes, all as direct children: enough for the lookups
	// the shell does in the markup it writes.
	set innerHTML(html) {
		this.children = []
		for (const [, tag, attributes] of html.matchAll(
			/<([a-z]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g
		)) {
			const child = new FakeElement(tag)
			for (const [, name, value = ''] of attributes.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
				child.setAttribute(name, value)
			}
			this.append(child)
		}
	}

	addEventListener(type, listener) {
		this.listeners[type] ||= []
		this.listeners[type].push(listener)
	}
	click() {
		for (const listener of this.listeners.click || []) listener({ target: this })
	}
	get previousElementSibling() {
		const siblings = this.parentElement?.children || []
		return siblings[siblings.indexOf(this) - 1] || null
	}

	get descendants() {
		return this.children.flatMap((child) => [child, ...child.descendants])
	}
	querySelectorAll(selector) {
		return this.descendants.filter((node) => matches(node, selector))
	}
	querySelector(selector) {
		return this.querySelectorAll(selector)[0] || null
	}
}

for (const [property, attribute] of Object.entries(REFLECTED)) {
	Object.defineProperty(FakeElement.prototype, property, {
		get() {
			return this.attributes.get(attribute) ?? ''
		},
		set(value) {
			this.attributes.set(attribute, String(value))
		},
	})
}

/** `tag#id[attr="value"]` parts with the descendant combinator: all the shell asks for here. */
function matches(node, selector) {
	const parts = selector.trim().split(/\s+/).map(parseCompound)
	if (!matchesCompound(node, parts.pop())) return false
	let ancestor = node.parentElement
	for (const part of parts.reverse()) {
		while (ancestor && !matchesCompound(ancestor, part)) ancestor = ancestor.parentElement
		if (!ancestor) return false
		ancestor = ancestor.parentElement
	}
	return true
}

function parseCompound(text) {
	return {
		tag: /^[a-z]+/i.exec(text)?.[0].toUpperCase() || null,
		id: /#([\w-]+)/.exec(text)?.[1] || null,
		attributes: [...text.matchAll(/\[([\w-]+)(?:(\^?=)"([^"]*)")?\]/g)].map(
			([, name, operator, value]) => ({ name, operator, value })
		),
	}
}

function matchesCompound(node, { tag, id, attributes }) {
	if (tag && node.tagName !== tag) return false
	if (id && node.id !== id) return false
	return attributes.every(({ name, operator, value }) => {
		const actual = node.getAttribute(name)
		if (actual === null) return false
		if (!operator) return true
		return operator === '=' ? actual === value : actual.startsWith(value)
	})
}

class FakeDocument {
	constructor() {
		this.title = ''
		this.listeners = {}
		this.documentElement = new FakeElement('html')
		this.documentElement.isRoot = true
		this.head = this.createElement('head')
		this.body = this.createElement('body')
		this.documentElement.append(this.head, this.body)
	}
	createElement(tagName) {
		return new FakeElement(tagName)
	}
	querySelector(selector) {
		return this.documentElement.querySelector(selector)
	}
	querySelectorAll(selector) {
		return this.documentElement.querySelectorAll(selector)
	}
	addEventListener(type, listener) {
		this.listeners[type] ||= []
		this.listeners[type].push(listener)
	}
}

class FakeObserver {
	observe() {}
	disconnect() {}
}

/**
 * A page at `url` with CRM's app element and, unless `layout` is false, CRM's layout in it
 * ('desktop' or 'mobile').
 */
export function fakePage(url = '/crm/deals/view/list', { layout = 'desktop' } = {}) {
	const document = new FakeDocument()
	const icon = document.createElement('link')
	icon.rel = 'icon'
	icon.href = `${ORIGIN}/assets/crm/favicon.png`
	document.head.append(icon)

	const app = document.createElement('div')
	app.id = 'app'
	document.body.append(app)
	if (layout) addLayout(document, { mobile: layout === 'mobile' })

	const { pathname, search, hash } = new URL(url, ORIGIN)
	const listeners = {}
	const window = {
		location: { origin: ORIGIN, pathname, search, hash, assigned: [] },
		listeners,
		addEventListener: (type, listener) => (listeners[type] ||= []).push(listener),
		/** A message as the browser delivers it to the page's listeners. */
		receive: (event) => {
			for (const listener of listeners.message || []) listener(event)
		},
	}
	window.location.assign = (target) => window.location.assigned.push(target)
	return { window, document }
}

/**
 * CRM's layout: the isolated root, the sidebar, and the content column with the header
 * bar and its slot. The mobile layout has no sidebar, and a menu button before the slot.
 */
export function addLayout(document, { mobile = false } = {}) {
	const make = (tag, className, parent, id) => {
		const element = document.createElement(tag)
		element.className = className
		if (id) element.id = id
		parent.append(element)
		return element
	}
	const root = make('div', 'flex h-screen w-screen isolate', document.querySelector('#app'))
	if (!mobile) make('div', 'relative flex h-full bg-surface-gray-1', root)
	const column = make('div', 'flex-1 flex flex-col h-full overflow-auto bg-surface-base', root)
	const bar = make('div', mobile ? 'flex pr-3' : 'flex border-b pr-5', column)
	if (mobile) make('button', 'size-7', make('div', 'z-20 ml-2 flex items-center', bar))
	make('div', 'flex-1', bar, 'app-header')
	return column
}

/** The shell's modules, in the order CRM's page loads them (pranera_crm/www/crm.py). */
export function shellModules() {
	const source = fs.readFileSync(path.resolve(SHELL_DIR, '../../../www/crm.py'), 'utf8')
	const listed = /SCRIPTS = \(([^)]*)\)/.exec(source)[1]
	return [...listed.matchAll(/"crm_shell\/(\w+)"/g)].map(([, name]) => name)
}

/**
 * Loads the shell into a fake page, as CRM's page does: each module is a script that
 * finds `window` and `document` as globals. With `router`, CRM's app is there with it.
 */
export function loadShell({ url, router, layout = 'desktop', modules = shellModules() } = {}) {
	const { window, document } = fakePage(url, { layout })
	if (router) {
		document.querySelector('#app').__vue_app__ = {
			config: { globalProperties: { $router: router } },
		}
	}
	const globals = {
		window,
		document,
		MutationObserver: FakeObserver,
		ResizeObserver: FakeObserver,
		requestAnimationFrame: (callback) => callback(),
		// the pinned reports: none
		fetch: async () => ({ ok: false }),
	}
	for (const name of modules) {
		const code = fs.readFileSync(path.join(SHELL_DIR, `${name}.js`), 'utf8')
		new Function(...Object.keys(globals), code)(...Object.values(globals))
	}
	return { shell: window.PraneraShell, window, document }
}
