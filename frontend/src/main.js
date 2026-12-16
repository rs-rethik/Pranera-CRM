import './index.css'

import { createApp } from 'vue'
import { FrappeUI, frappeRequest, setConfig } from 'frappe-ui'
import App from './App.vue'
import router from './router'
import { redirectToLogin } from './lib/api'
import { applySiteProperties } from './lib/site'
import translationPlugin, { setTranslations } from './translation'

// The old Convert to Deal wizard was an installable app with a service worker at /deal_wizard/.
// Remove it and its caches from browsers that still have it.
// TODO(2027-06): remove once every browser has opened the page since this release.
async function removeOldServiceWorker() {
	if (!('serviceWorker' in navigator)) return
	const registrations = await navigator.serviceWorker.getRegistrations()
	const old = registrations.filter((r) => new URL(r.scope).pathname === '/deal_wizard/')
	if (!old.length) return
	await Promise.all(old.map((r) => r.unregister()))
	const names = await caches.keys()
	await Promise.all(
		names.filter((n) => n.startsWith('pranera-crm')).map((n) => caches.delete(n))
	)
}

async function loadDevBoot() {
	const values = await frappeRequest({
		url: '/api/method/pranera_crm.www.deal_wizard.get_context_for_dev',
	})
	for (const key in values) window[key] = values[key]
}

async function boot() {
	if (import.meta.env.DEV) {
		try {
			await loadDevBoot()
		} catch (err) {
			document.body.innerHTML = `<pre style="padding:16px">Could not load boot data: ${err?.message}\nIs developer_mode enabled on the site (bench set-config developer_mode 1)?</pre>`
			return
		}
	}

	if (!window.pranera_user || window.pranera_user === 'Guest') {
		redirectToLogin()
		return
	}

	setTranslations(window.translated_messages)
	applySiteProperties()

	setConfig('resourceFetcher', frappeRequest)
	const app = createApp(App)
	app.use(translationPlugin)
	app.use(FrappeUI, { socketio: false })
	app.use(router)
	app.mount('#app')

	removeOldServiceWorker().catch((err) =>
		console.warn('Pranera CRM: could not remove the old service worker', err)
	)
}

boot()
