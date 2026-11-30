import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	comparisonOptions,
	deliveredTrendOptions,
	orderTrendOptions,
	personBarsOptions,
	stageBarsOptions,
} from '@/lib/dashboardCharts'
import {
	DEFAULTS,
	allowedGranularities,
	apiParams,
	bucketCount,
	compactAmount,
	filtersFromQuery,
	formatKgs,
	granularityFor,
	periodLabel,
	presetRange,
	queryFromFilters,
	siteToday,
	weekStartsOn,
	withAllowedGranularity,
} from '@/lib/dashboard'

const INR = { currency: 'INR', currency_symbol: '₹', number_format: '#,##,###.##' }
const USD = { currency: 'USD', currency_symbol: '$', number_format: '#,###.##' }

describe('presetRange', () => {
	const friday = new Date(2026, 10, 27) // Friday 27 Nov 2026
	const MONDAY = 1
	const SUNDAY = 0

	it('gives the first and last day of each preset', () => {
		expect(presetRange('today', friday, MONDAY)).toEqual({
			from: '2026-11-27',
			to: '2026-11-27',
		})
		expect(presetRange('this_month', friday, MONDAY)).toEqual({
			from: '2026-11-01',
			to: '2026-11-30',
		})
		expect(presetRange('this_year', friday, MONDAY)).toEqual({
			from: '2026-01-01',
			to: '2026-12-31',
		})
	})

	it('starts the week on the day System Settings names', () => {
		expect(presetRange('this_week', friday, MONDAY)).toEqual({
			from: '2026-11-23',
			to: '2026-11-29',
		})
		expect(presetRange('this_week', friday, SUNDAY)).toEqual({
			from: '2026-11-22',
			to: '2026-11-28',
		})
		// on the first day of the week itself
		expect(presetRange('this_week', new Date(2026, 10, 22), SUNDAY).from).toBe('2026-11-22')
		expect(presetRange('this_week', new Date(2026, 10, 29), MONDAY).from).toBe('2026-11-23')
	})

	it('reads the first day of the week from the site, Sunday when unset', () => {
		expect(weekStartsOn({ first_day_of_the_week: 'Monday' })).toBe(1)
		expect(weekStartsOn({ first_day_of_the_week: 'Saturday' })).toBe(6)
		expect(weekStartsOn({})).toBe(0)
	})
})

describe('siteToday', () => {
	// 29 Nov 2026 00:30 in India is still 28 Nov in Los Angeles and in UTC
	const justAfterMidnightInIndia = new Date('2026-11-28T19:00:00Z')
	const isoDay = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')

	it("is the date in the site time zone, not in the browser's", () => {
		const india = { timezone: { system: 'Asia/Kolkata' } }
		const losAngeles = { timezone: { system: 'America/Los_Angeles' } }
		expect(isoDay(siteToday(india, justAfterMidnightInIndia))).toBe('2026-11-29')
		expect(isoDay(siteToday(losAngeles, justAfterMidnightInIndia))).toBe('2026-11-28')
	})

	it('falls back to the browser date for an unknown or missing zone', () => {
		const now = new Date(2026, 10, 27, 15, 0)
		expect(isoDay(siteToday({ timezone: { system: 'Not/A_Zone' } }, now))).toBe('2026-11-27')
		expect(isoDay(siteToday({}, now))).toBe('2026-11-27')
	})
})

describe('the grouping a range allows', () => {
	it('counts the bars of a trend', () => {
		expect(bucketCount('day', '2026-01-01', '2026-12-31')).toBe(365)
		expect(bucketCount('month', '2026-01-01', '2026-12-31')).toBe(12)
		expect(bucketCount('year', '2000-01-01', '2026-12-31')).toBe(27)
		expect(bucketCount('day', '2028-02-01', '2028-02-29')).toBe(29) // a leap February
	})

	it('drops the groupings that would draw more than 400 bars', () => {
		expect(allowedGranularities('2026-01-01', '2026-12-31')).toEqual([
			'day',
			'week',
			'month',
			'year',
		])
		expect(allowedGranularities('2020-01-01', '2026-12-31')).toEqual(['week', 'month', 'year'])
		expect(allowedGranularities('1990-01-01', '2026-12-31')).toEqual(['year'])
	})

	it('moves a range that is too long for its grouping to the finest one that fits', () => {
		const long = { ...DEFAULTS, preset: 'custom', from: '2020-01-01', to: '2026-12-31' }
		expect(withAllowedGranularity({ ...long, granularity: 'day' }).granularity).toBe('week')
		expect(withAllowedGranularity({ ...long, granularity: 'month' }).granularity).toBe('month')
		const fromLink = filtersFromQuery({
			preset: 'custom',
			from: '2020-01-01',
			to: '2026-12-31',
			granularity: 'day',
		})
		expect(fromLink.granularity).toBe('week')
	})
})

describe('filters in the URL', () => {
	it('reads nothing as the defaults', () => {
		expect(filtersFromQuery({})).toEqual(DEFAULTS)
	})

	it('keeps a plain link short and the grouping that goes with the period implicit', () => {
		expect(queryFromFilters({ ...DEFAULTS })).toEqual({})
		const year = { ...DEFAULTS, preset: 'this_year', granularity: granularityFor('this_year') }
		expect(queryFromFilters(year)).toEqual({ preset: 'this_year' })
	})

	it('round-trips Sales Persons, territory, grouping and a custom range', () => {
		const filters = {
			...DEFAULTS,
			preset: 'custom',
			from: '2026-10-01',
			to: '2026-10-15',
			granularity: 'day',
			persons: ['Kaviya', 'Mahendran K'],
			territory: 'KONGU',
		}
		expect(filtersFromQuery(queryFromFilters(filters))).toEqual(filters)
	})

	it('drops a malformed range, preset or grouping', () => {
		expect(filtersFromQuery({ preset: 'custom', from: 'soon', to: '2026-10-01' })).toEqual(
			DEFAULTS
		)
		expect(filtersFromQuery({ preset: 'forever' }).preset).toBe('this_month')
		expect(filtersFromQuery({ granularity: 'hourly' }).granularity).toBe('week')
	})

	it('sends the Sales Persons as a JSON list', () => {
		const params = apiParams({ ...DEFAULTS, persons: ['Kaviya'] })
		expect(params.sales_persons).toBe('["Kaviya"]')
		expect(apiParams({ ...DEFAULTS }).sales_persons).toBe('')
	})
})

describe('formatKgs', () => {
	it('groups kilograms the Indian way', () => {
		expect(formatKgs(125000, { site: INR })).toBe('1,25,000 Kg')
		expect(formatKgs(12.5, { site: INR })).toBe('12.5 Kg')
	})

	it('shows tonnes from 10,000 kg when short', () => {
		expect(formatKgs(9999, { short: true, site: INR })).toBe('9,999 Kg')
		expect(formatKgs(18400, { short: true, site: INR })).toBe('18.4 t')
		expect(formatKgs(339198, { short: true, site: INR })).toBe('339 t')
	})
})

describe('compactAmount', () => {
	it('writes rupees in lakh and crore', () => {
		expect(compactAmount(85000, INR)).toBe('₹ 85,000')
		expect(compactAmount(320000, INR)).toBe('₹ 3.2 L')
		expect(compactAmount(12500000, INR)).toBe('₹ 1.25 Cr')
	})

	it('writes other currencies in thousands and millions', () => {
		expect(compactAmount(1200000, USD)).toBe('$ 1.2 M')
	})
})

describe('periodLabel', () => {
	it('names a day, a week, a month and a year', () => {
		expect(periodLabel('2026-11-27', 'day')).toBe('27 Nov')
		expect(periodLabel('2026-11-23', 'week')).toBe('w/c 23 Nov')
		expect(periodLabel('2026-11-01', 'month')).toBe('Nov 2026')
		expect(periodLabel('2026-01-01', 'year')).toBe('2026')
	})
})

describe('chart tooltips', () => {
	afterEach(() => vi.unstubAllGlobals())

	it('stay inside their chart, so the edge of the page never cuts one', () => {
		// the charts read their colours from the theme's CSS variables
		vi.stubGlobal('document', { documentElement: {} })
		vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }))
		const period = { kgs: 0, deals: 0 }
		const delivered = {
			unit: 'month',
			trend: [{ period: '2026-11-01', kgs: 1200, deals: 2 }],
			comparison: { current: period, previous: period, last_year: period },
		}
		const orders = {
			unit: 'month',
			trend: [{ period: '2026-11-01', orders: 1, kgs: 900, value: 85000 }],
		}
		const charts = [
			stageBarsOptions([{ status: 'Qualification', kgs: 500, deals: 1 }]),
			personBarsOptions([{ sales_person: 'Kaviya Demo', kgs: 500, deals: 1 }]),
			deliveredTrendOptions(delivered),
			comparisonOptions(delivered.comparison),
			orderTrendOptions(orders),
		]
		for (const chart of charts) expect(chart.tooltip.confine).toBe(true)
	})
})
