import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import frappeui from 'frappe-ui/vite'

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [
		// Same setup as Frappe CRM: dev proxy to the bench webserver, Jinja boot
		// data (csrf_token etc.) injected into the built index.html, and the build
		// written to pranera_crm/public/frontend + copied to www/deal_wizard.html.
		frappeui({
			frappeProxy: true,
			lucideIcons: true,
			jinjaBootData: true,
			buildConfig: {
				indexHtmlPath: '../pranera_crm/www/deal_wizard.html',
				emptyOutDir: true,
				sourcemap: false,
			},
		}),
		vue(),
	],
	resolve: {
		alias: {
			'@': path.resolve(import.meta.dirname, 'src'),
		},
		dedupe: ['vue', 'vue-router', 'frappe-ui'],
	},
	optimizeDeps: {
		include: ['feather-icons', 'tailwind.config.js', 'interactjs'],
	},
})
