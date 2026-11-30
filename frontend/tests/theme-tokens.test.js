/**
 * Every themed colour class the dashboard uses (bg-surface-*, text-ink-*, border-outline-*)
 * must be a token of the installed frappe-ui. Tailwind writes no CSS for an unknown token,
 * so the element has no colour at all: with `bg-surface-white` the sticky header of every
 * table was transparent, and rows showed through it as they scrolled.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import colors from '../node_modules/frappe-ui/tailwind/generated/colors.json'

const ROOT = path.resolve(import.meta.dirname, '../src')
const FILES = [
	'pages/DealDashboard.vue',
	...fs
		.readdirSync(`${ROOT}/components/dashboard`)
		.map((name) => `components/dashboard/${name}`),
]
const GROUPS = { surface: 'surface', ink: 'ink', outline: 'outline' }
const known = (group, name) => name in colors.themedVariables.light[group]

describe('theme colour classes of the dashboard', () => {
	it('are all tokens of frappe-ui', () => {
		const unknown = []
		for (const file of FILES) {
			const source = fs.readFileSync(`${ROOT}/${file}`, 'utf8')
			for (const [, group, name] of source.matchAll(
				/(?:^|[\s"'`:])(?:[a-z-]+:)*!?(?:bg|text|border|ring|divide|fill|stroke)-(surface|ink|outline)-([a-z0-9-]+?)(?:\/\d+)?(?=[\s"'`])/g
			)) {
				if (!known(GROUPS[group], name)) unknown.push(`${file}: ${group}-${name}`)
			}
		}
		expect(unknown).toEqual([])
	})

	it('knows a real token from a missing one', () => {
		expect(known('surface', 'elevation-1')).toBe(true)
		expect(known('surface', 'white')).toBe(false)
	})
})
