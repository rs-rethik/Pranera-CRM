import { createRouter, createWebHistory } from 'vue-router'
import { embedded, onShellMessage, toShell } from '@/lib/embed'
import { __ } from '@/translation'

export const router = createRouter({
	history: createWebHistory('/deal_wizard/'),
	routes: [
		{ path: '/', name: 'Home', component: () => import('@/pages/Home.vue') },
		// the next three are pages of CRM: pranera_crm/public/js/crm_shell shows them inside it
		{ path: '/reports', name: 'Reports', component: () => import('@/pages/Reports.vue') },
		{
			path: '/reports/:reportName',
			name: 'Report',
			component: () => import('@/pages/Report.vue'),
			props: true,
		},
		{
			path: '/dashboard',
			name: 'DealDashboard',
			component: () => import('@/pages/DealDashboard.vue'),
			meta: { title: 'Deal Dashboard' },
		},
		{
			path: '/:name',
			name: 'Wizard',
			component: () => import('@/pages/Wizard.vue'),
			props: true,
		},
	],
	scrollBehavior: () => ({ top: 0 }),
})

// Inside CRM, CRM's router owns the history: its route says where this SPA is, and Back
// and Forward are its own. So nothing here adds a history entry.
if (embedded) router.push = router.replace

router.afterEach((to, from, failure) => {
	if (failure) return
	// tell CRM where the SPA is, so its route (the link, the sidebar item) follows
	const query = Object.fromEntries(Object.entries(to.query).filter(([key]) => key !== 'embed'))
	toShell({ type: 'pranera:panel-route', path: to.path, query })
	// on its own, the page names the browser tab itself; inside CRM the shell does
	if (!embedded && to.meta.title) document.title = __(to.meta.title)
})

// CRM's route changed (Back, another pinned report): go there without a reload
onShellMessage('pranera:navigate', ({ path, query }) => {
	if (typeof path === 'string') router.replace({ path, query: { ...query, embed: '1' } })
})
router.isReady().then(() => toShell({ type: 'pranera:ready' }))

export default router
