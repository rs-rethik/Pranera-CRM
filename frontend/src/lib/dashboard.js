import { __ } from '@/translation'
import { formatNumber } from './format'
import { getSite } from './site'

export const API = 'pranera_crm.deal_dashboard.api'

export const PRESETS = [
	{ value: 'today', label: __('Today') },
	{ value: 'this_week', label: __('This week') },
	{ value: 'this_month', label: __('This month') },
	{ value: 'this_year', label: __('This year') },
	{ value: 'custom', label: __('Custom range') },
]

export const GRANULARITIES = [
	{ value: 'day', label: __('Daily') },
	{ value: 'week', label: __('Weekly') },
	{ value: 'month', label: __('Monthly') },
	{ value: 'year', label: __('Yearly') },
]

// the trend grouping a preset starts with; the user can change it
const PRESET_GRANULARITY = {
	today: 'day',
	this_week: 'day',
	this_month: 'week',
	this_year: 'month',
	custom: 'week',
}

export const DEFAULTS = {
	preset: 'this_month',
	granularity: 'week',
	from: '',
	to: '',
	persons: [],
	territory: '',
}

export const NO_SALES_PERSON = '__none__'

const iso = (date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
		date.getDate()
	).padStart(2, '0')}`

const fromIso = (text) => {
	const [year, month, day] = text.split('-').map(Number)
	return new Date(year, month - 1, day)
}

/**
 * Today in the site's time zone, as a local-midnight Date. The server keeps every date
 * in that zone, so "today" must not follow the clock of a browser somewhere else.
 */
export function siteToday(site = getSite(), now = new Date()) {
	const zone = site.timezone?.system
	if (zone) {
		try {
			const parts = new Intl.DateTimeFormat('en-CA', {
				timeZone: zone,
				year: 'numeric',
				month: '2-digit',
				day: '2-digit',
			})
			return fromIso(parts.format(now))
		} catch {
			// a zone name this browser does not know: its own date is the best guess
		}
	}
	return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The first day of the week from System Settings, as a Date.getDay() number; Sunday when unset. */
export function weekStartsOn(site = getSite()) {
	return Math.max(WEEKDAYS.indexOf(site.first_day_of_the_week), 0)
}

/** First and last day of a preset, as YYYY-MM-DD. */
export function presetRange(preset, today = siteToday(), weekStart = weekStartsOn()) {
	const year = today.getFullYear()
	const month = today.getMonth()
	const day = today.getDate()
	const firstOfWeek = day - ((today.getDay() - weekStart + 7) % 7)
	const ranges = {
		today: [today, today],
		this_week: [new Date(year, month, firstOfWeek), new Date(year, month, firstOfWeek + 6)],
		this_month: [new Date(year, month, 1), new Date(year, month + 1, 0)],
		this_year: [new Date(year, 0, 1), new Date(year, 11, 31)],
	}
	const [from, to] = ranges[preset] || ranges.this_month
	return { from: iso(from), to: iso(to) }
}

export function granularityFor(preset) {
	return PRESET_GRANULARITY[preset] || DEFAULTS.granularity
}

// the server refuses a trend with more bars than this (filters.py MAX_BUCKETS)
export const MAX_BUCKETS = 400

/** How many bars a trend from `from` to `to` has, give or take one for a part week. */
export function bucketCount(unit, from, to) {
	const first = fromIso(from)
	const last = fromIso(to)
	const days = Math.round((last - first) / 86400000) + 1
	if (unit === 'day') return days
	if (unit === 'week') return Math.ceil(days / 7) + 1
	const months =
		(last.getFullYear() - first.getFullYear()) * 12 + last.getMonth() - first.getMonth() + 1
	return unit === 'month' ? months : last.getFullYear() - first.getFullYear() + 1
}

/** The groupings a range can be drawn in without more bars than a chart can show. */
export function allowedGranularities(from, to) {
	return GRANULARITIES.map((g) => g.value).filter(
		(unit) => bucketCount(unit, from, to) <= MAX_BUCKETS
	)
}

/** The filters with a grouping their range allows: the finest allowed one when theirs is too fine. */
export function withAllowedGranularity(filters) {
	const { from, to } = dateRange(filters)
	const allowed = allowedGranularities(from, to)
	if (!allowed.length || allowed.includes(filters.granularity)) return filters
	return { ...filters, granularity: allowed[0] }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** The filters a dashboard link carries; anything missing or malformed is the default. */
export function filtersFromQuery(query = {}) {
	const filters = { ...DEFAULTS, persons: [] }
	if (PRESETS.some((preset) => preset.value === query.preset)) filters.preset = query.preset
	filters.granularity = GRANULARITIES.some((g) => g.value === query.granularity)
		? query.granularity
		: granularityFor(filters.preset)
	if (typeof query.territory === 'string') filters.territory = query.territory
	if (typeof query.persons === 'string' && query.persons) {
		filters.persons = query.persons.split('|').filter(Boolean)
	}
	if (filters.preset === 'custom') {
		const valid =
			ISO_DATE.test(query.from) && ISO_DATE.test(query.to) && query.from <= query.to
		if (valid) Object.assign(filters, { from: query.from, to: query.to })
		else
			Object.assign(filters, {
				preset: DEFAULTS.preset,
				granularity: granularityFor(DEFAULTS.preset),
			})
	}
	return withAllowedGranularity(filters)
}

/** Only what differs from the defaults, so a plain link stays short. */
export function queryFromFilters(filters) {
	const query = {}
	if (filters.preset !== DEFAULTS.preset) query.preset = filters.preset
	if (filters.granularity !== granularityFor(filters.preset))
		query.granularity = filters.granularity
	if (filters.territory) query.territory = filters.territory
	if (filters.persons?.length) query.persons = filters.persons.join('|')
	if (filters.preset === 'custom') Object.assign(query, { from: filters.from, to: filters.to })
	return query
}

export function dateRange(filters) {
	if (filters.preset === 'custom') return { from: filters.from, to: filters.to }
	return presetRange(filters.preset)
}

export function apiParams(filters) {
	const { from, to } = dateRange(filters)
	return {
		from_date: from,
		to_date: to,
		granularity: filters.granularity,
		sales_persons: filters.persons?.length ? JSON.stringify(filters.persons) : '',
		territory: filters.territory,
	}
}

const indianSite = (site) => site.currency === 'INR' || site.number_format === '#,##,###.##'

/** Kilograms: 1,25,000 Kg in full; tonnes from 10,000 kg when `short`. */
export function formatKgs(value, { short = false, site = getSite() } = {}) {
	const kgs = Number(value) || 0
	if (short && Math.abs(kgs) >= 10000) {
		const tonnes = kgs / 1000
		const precision = Math.abs(tonnes) >= 100 ? 0 : 1
		return `${formatNumber(tonnes, { precision, site })} t`
	}
	const precision = Number.isInteger(kgs) || Math.abs(kgs) >= 100 ? 0 : 1
	return `${formatNumber(kgs, { precision, site })} Kg`
}

const INDIAN_UNITS = [
	[1e7, __('Cr')],
	[1e5, __('L')],
]
const WESTERN_UNITS = [
	[1e9, 'B'],
	[1e6, 'M'],
	[1e3, 'K'],
]

/** A short amount for cards and axes: ₹ 3.2 L, ₹ 1.25 Cr, $ 4.5 M. */
export function compactAmount(value, site = getSite()) {
	const number = Number(value) || 0
	const symbol = site.currency_symbol ? `${site.currency_symbol} ` : ''
	const units = indianSite(site) ? INDIAN_UNITS : WESTERN_UNITS
	const unit = units.find(([size]) => Math.abs(number) >= size)
	if (!unit) return symbol + formatNumber(number, { precision: 0, site })
	const scaled = number / unit[0]
	const precision = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2
	return `${symbol}${trimZeros(formatNumber(scaled, { precision, site }))} ${unit[1]}`
}

/** The full amount with the site's grouping, for tooltips and tables. */
export function fullAmount(value, site = getSite()) {
	const amount = formatNumber(Number(value) || 0, { precision: 0, site })
	return site.currency_symbol ? `${site.currency_symbol} ${amount}` : amount
}

function trimZeros(text) {
	return /[.,]\d*0$/.test(text) ? text.replace(/([.,]\d*?)0+$/, '$1').replace(/[.,]$/, '') : text
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A trend bar's label: '27 Nov', 'w/c 23 Nov', 'Nov 2026' or '2026'. */
export function periodLabel(period, unit) {
	const [year, month, day] = period.split('-').map(Number)
	const name = __(MONTHS[month - 1])
	if (unit === 'year') return String(year)
	if (unit === 'month') return `${name} ${year}`
	if (unit === 'week') return __('w/c {0}', [`${day} ${name}`])
	return `${day} ${name}`
}

export function personLabel(person) {
	return person || __('No Sales Person')
}
