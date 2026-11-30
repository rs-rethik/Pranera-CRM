<template>
	<!-- A page of CRM: pranera_crm/public/js/crm_shell shows it in CRM's content column, with
	     its title in CRM's own header bar. Opened on its own, it draws the header itself. -->
	<main class="flex h-dvh flex-col overflow-hidden bg-surface-base">
		<header
			v-if="!nativeHeader"
			class="flex h-10.5 shrink-0 items-center justify-between gap-2 border-b py-[7px] pl-2 pr-3 sm:pl-5 sm:pr-5"
		>
			<Breadcrumbs :items="[{ label: __('Deal Dashboard') }]" />
			<div class="flex items-center gap-2">
				<span class="hidden text-sm text-ink-gray-5 sm:inline">{{ periodNote }}</span>
				<Button
					variant="ghost"
					icon="lucide-refresh-cw"
					:aria-label="__('Refresh')"
					:loading="loadingAny"
					@click="refresh"
				/>
				<Button
					v-if="!embedded"
					:label="__('Back to CRM')"
					icon-left="lucide-arrow-left"
					@click="goToCrm"
				/>
			</div>
		</header>

		<div class="min-h-0 flex-1 overflow-y-auto bg-surface-gray-1">
			<div class="mx-auto flex max-w-[1400px] flex-col gap-4 px-3 py-4 sm:px-5">
				<div class="flex flex-wrap items-start gap-2">
					<FilterBar
						class="min-w-0 flex-1"
						:filters="filters"
						:options="options"
						@change="setFilters"
						@reset="setFilters({ ...DEFAULTS, persons: [] })"
					/>
					<!-- the header bar is CRM's, so the page's own tools sit with its filters -->
					<div v-if="nativeHeader" class="ml-auto flex h-7 items-center gap-2">
						<span class="hidden text-sm text-ink-gray-5 md:inline">{{
							periodNote
						}}</span>
						<Button
							variant="ghost"
							icon="lucide-refresh-cw"
							:aria-label="__('Refresh')"
							:loading="loadingAny"
							@click="refresh"
						/>
					</div>
				</div>
				<p v-if="noSalesPerson" class="text-sm text-ink-gray-6">
					{{
						__(
							'Your user is not linked to a Sales Person, so customer and order numbers are empty. Ask your manager to link your Employee to a Sales Person.'
						)
					}}
				</p>
				<p v-if="teamHead" class="text-sm text-ink-gray-6">
					{{
						__(
							"Customers and orders include your team. Deals include only those CRM shows you: your own and those assigned to you, until CRM's sales hierarchy is turned on."
						)
					}}
				</p>
				<div v-if="errors.length" class="flex flex-wrap items-center gap-3">
					<ErrorMessage v-for="message in errors" :key="message" :message="message" />
					<Button :label="__('Try again')" icon-left="lucide-rotate-cw" @click="retry" />
				</div>

				<h2 class="pt-1 text-lg font-semibold text-ink-gray-9">{{ __('Customers') }}</h2>
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<KpiCard
						v-for="card in customerCards"
						:key="card.segment"
						:label="card.label"
						:value="card.value"
						:hint="card.hint"
						:loading="waiting.customers"
						:error="failed.customers"
						@open="openList(card.label, card.segment)"
					/>
				</div>
				<ChartCard
					:title="__('Customers by Sales Person')"
					:subtitle="__('Select a number to see the customers')"
					:loading="waiting.customers"
					:error="failed.customers"
					:empty="!data.customers?.by_sales_person.length"
					:empty-text="__('No active, new or potential customers for these filters.')"
					fit
				>
					<PersonTable
						:rows="data.customers.by_sales_person"
						:columns="customerColumns"
						@open="({ row, column }) => openPerson(column, row)"
					/>
				</ChartCard>

				<h2 class="pt-2 text-lg font-semibold text-ink-gray-9">{{ __('Deals') }}</h2>
				<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
					<KpiCard
						:label="__('Pipeline')"
						:value="
							data.deals ? formatKgs(data.deals.pipeline.kgs, { short: true }) : ''
						"
						:tooltip="data.deals ? formatKgs(data.deals.pipeline.kgs) : ''"
						:hint="data.deals ? pipelineHint : ''"
						:loading="waiting.deals"
						:error="failed.deals"
						@open="openList(__('Pipeline'), 'pipeline')"
					/>
					<KpiCard
						:label="__('Delivered')"
						:value="
							data.deals ? formatKgs(delivered.current.kgs, { short: true }) : ''
						"
						:tooltip="data.deals ? formatKgs(delivered.current.kgs) : ''"
						:hint="data.deals ? deliveredHint : ''"
						:change="data.deals ? delivered.vs_previous.pct : null"
						:loading="waiting.deals"
						:error="failed.deals"
						@open="openList(__('Delivered deals'), 'delivered')"
					/>
					<KpiCard
						:label="__('Win rate')"
						:value="winRate"
						:hint="
							data.deals
								? __('{0} won · {1} lost', [
										data.deals.conversion.won,
										data.deals.conversion.lost,
								  ])
								: ''
						"
						:tooltip="
							__(
								'Order Confirmed, Dispatched or Delivered against Lost, for deals created in the period'
							)
						"
						:loading="waiting.deals"
						:error="failed.deals"
						@open="openList(__('Won and lost deals'), 'closed')"
					/>
					<KpiCard
						:label="__('Sales Orders from deals')"
						:value="data.orders ? compactAmount(data.orders.value) : ''"
						:tooltip="data.orders ? fullAmount(data.orders.value) : ''"
						:hint="data.orders ? orderHint : ''"
						:loading="waiting.orders"
						:error="failed.orders"
						@open="openList(__('Sales Orders from deals'), 'sales_orders')"
					/>
				</div>

				<div class="grid grid-cols-1 gap-3 lg:grid-cols-2">
					<ChartCard
						:title="__('Pipeline by stage')"
						:subtitle="__('Kg · deals, as of today')"
						:loading="waiting.deals"
						:error="failed.deals"
						:empty="!data.deals?.pipeline.deals"
						:empty-text="__('No open deals for these filters.')"
					>
						<ECharts
							:class="CHART"
							:options="charts.stages"
							:events="{
								click: (p) =>
									openList(
										data.deals.pipeline.by_stage[p.dataIndex].status,
										'pipeline',
										{
											stage: data.deals.pipeline.by_stage[p.dataIndex]
												.status,
										}
									),
							}"
						/>
					</ChartCard>
					<ChartCard
						:title="__('Pipeline by Sales Person')"
						:subtitle="__('Kg · deals, as of today')"
						:loading="waiting.deals"
						:error="failed.deals"
						:empty="!data.deals?.pipeline.deals"
						:empty-text="__('No open deals for these filters.')"
					>
						<ECharts
							:class="CHART"
							:options="charts.people"
							:events="{
								click: (p) =>
									openPipelinePerson(
										data.deals.pipeline.by_sales_person[p.dataIndex]
									),
							}"
						/>
					</ChartCard>

					<ChartCard
						:title="__('Delivered')"
						:subtitle="trendSubtitle"
						:loading="waiting.deals"
						:error="failed.deals"
						:empty="!delivered?.current.deals"
						:empty-text="__('No deal was delivered in this period.')"
					>
						<ECharts
							:class="CHART"
							:options="charts.delivered"
							:events="{
								click: (p) =>
									openBucket(
										'delivered',
										data.deals.delivered.trend[p.dataIndex]
									),
							}"
						/>
					</ChartCard>
					<ChartCard
						:title="__('Delivered: this period against earlier ones')"
						:loading="waiting.deals"
						:error="failed.deals"
						:empty="
							!delivered ||
							!(
								delivered.current.deals ||
								delivered.previous.deals ||
								delivered.last_year.deals
							)
						"
						:empty-text="
							__(
								'No deliveries in this period, the period before or the same dates last year.'
							)
						"
					>
						<div class="flex h-full flex-col gap-2">
							<div class="flex flex-wrap gap-x-4 gap-y-1">
								<ChangeBadge
									:change="delivered.vs_previous"
									:label="__('vs previous period')"
								/>
								<ChangeBadge
									:change="delivered.vs_last_year"
									:label="__('vs same period last year')"
								/>
							</div>
							<ECharts
								:class="'min-h-0 w-full flex-1'"
								:options="charts.comparison"
							/>
						</div>
					</ChartCard>

					<ChartCard
						:title="__('Conversion by stage')"
						:subtitle="__('Deals created in the period')"
						:loading="waiting.deals"
						:error="failed.deals"
						:empty="!data.deals?.conversion.deals"
						:empty-text="__('No deals were created in this period.')"
						fit
					>
						<ConversionSteps
							:steps="data.deals.conversion.stages"
							@open="
								(step) =>
									openList(
										__('Deals that reached {0}', [step.stage]),
										'conversion',
										{
											stage: step.stage,
										}
									)
							"
						/>
					</ChartCard>
					<ChartCard
						:title="__('Sales Orders from deals')"
						:subtitle="orderTrendSubtitle"
						:loading="waiting.orders"
						:error="failed.orders"
						:empty="!data.orders?.orders"
						:empty-text="__('No Sales Order was made from a deal in this period.')"
					>
						<ECharts
							:class="CHART"
							:options="charts.orders"
							:events="{
								click: (p) =>
									openBucket('sales_orders', data.orders.trend[p.dataIndex]),
							}"
						/>
					</ChartCard>
				</div>

				<ChartCard
					:title="__('Sales Orders from deals by Sales Person')"
					:subtitle="__('Select a number to see the orders')"
					:loading="waiting.orders"
					:error="failed.orders"
					:empty="!data.orders?.by_sales_person.length"
					:empty-text="__('No Sales Order was made from a deal in this period.')"
					fit
				>
					<PersonTable
						:rows="data.orders.by_sales_person"
						:columns="orderColumns"
						@open="
							({ row }) =>
								openList(
									`${__('Sales Orders from deals')} · ${personLabel(
										row.sales_person
									)}`,
									'sales_orders',
									{ sales_person: personValue(row.sales_person) }
								)
						"
					/>
				</ChartCard>
			</div>
		</div>

		<Dialog v-model="list.open" :title="list.title" size="5xl">
			<template #default>
				<RowsTable
					v-if="list.open"
					class="max-h-[60vh]"
					:segment="list.segment"
					:narrow="list.narrow"
					:params="params"
				/>
			</template>
		</Dialog>
	</main>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Breadcrumbs, Button, Dialog, ECharts, ErrorMessage } from 'frappe-ui'
import ChangeBadge from '@/components/dashboard/ChangeBadge.vue'
import ChartCard from '@/components/dashboard/ChartCard.vue'
import ConversionSteps from '@/components/dashboard/ConversionSteps.vue'
import FilterBar from '@/components/dashboard/FilterBar.vue'
import KpiCard from '@/components/dashboard/KpiCard.vue'
import PersonTable from '@/components/dashboard/PersonTable.vue'
import RowsTable from '@/components/dashboard/RowsTable.vue'
import { apiGet, errorMessage } from '@/lib/api'
import { embedded, nativeHeader, onShellMessage } from '@/lib/embed'
import {
	API,
	DEFAULTS,
	GRANULARITIES,
	NO_SALES_PERSON,
	apiParams,
	compactAmount,
	dateRange,
	filtersFromQuery,
	formatKgs,
	fullAmount,
	periodLabel,
	personLabel,
	queryFromFilters,
} from '@/lib/dashboard'
import {
	comparisonOptions,
	deliveredTrendOptions,
	orderTrendOptions,
	personBarsOptions,
	stageBarsOptions,
} from '@/lib/dashboardCharts'
import { formatDate } from '@/lib/format'
import { __ } from '@/translation'

const CHART = 'h-full w-full'
const SECTIONS = { customers: 'customers', deals: 'deals', orders: 'sales_orders' }

const route = useRoute()
const router = useRouter()

const filters = ref(filtersFromQuery(route.query))
const params = computed(() => apiParams(filters.value))
const options = ref({
	sales_persons: [],
	territories: [],
	sees_all: false,
	own_sales_person: null,
})
const data = reactive({ customers: null, deals: null, orders: null })
const loading = reactive({ customers: false, deals: false, orders: false })
const sectionErrors = reactive({ customers: '', deals: '', orders: '' })
const list = reactive({ open: false, title: '', segment: 'pipeline', narrow: {} })
const requests = { customers: 0, deals: 0, orders: 0 }

const loadingAny = computed(() => Object.values(loading).some(Boolean))
const errors = computed(() => [...new Set(Object.values(sectionErrors).filter(Boolean))])
// per section: no answer yet, and why not. A skeleton means "still loading", never "failed".
const waiting = computed(() => mapSections((key) => !data[key] && !sectionErrors[key]))
const failed = computed(() => mapSections((key) => (data[key] ? '' : sectionErrors[key])))
const mapSections = (fn) => Object.fromEntries(Object.keys(SECTIONS).map((key) => [key, fn(key)]))
const noSalesPerson = computed(
	() => options.value.loaded && !options.value.sees_all && !options.value.own_sales_person
)
const delivered = computed(() => data.deals?.delivered.comparison)
// someone with Sales Persons below them, who sees deals only through CRM's own rule
const teamHead = computed(
	() => options.value.loaded && !options.value.sees_all && options.value.sales_persons.length > 1
)
const periodNote = computed(() => {
	const { from, to } = dateRange(filters.value)
	return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`
})
const granularityLabel = computed(
	() => GRANULARITIES.find((g) => g.value === filters.value.granularity)?.label
)
const trendSubtitle = computed(() => __('{0}, Kg', [granularityLabel.value]))
// the order bars are money, not kilograms
const orderTrendSubtitle = computed(() => __('{0}, value', [granularityLabel.value]))
// customers and their orders carry ERPNext territories, a different tree: the filter cannot reach them
const noTerritory = computed(() => (filters.value.territory ? ` · ${__('all territories')}` : ''))
const winRate = computed(() => {
	const rate = data.deals?.conversion.win_rate
	if (!data.deals) return ''
	return rate === null || rate === undefined ? '—' : `${Math.round(rate)}%`
})
const pipelineHint = computed(() => {
	const pipeline = data.deals.pipeline
	const deals = count(pipeline.deals, __('1 open deal'), __('{0} open deals'))
	const lines = count(pipeline.not_in_kgs, __('1 line not in Kg'), __('{0} lines not in Kg'))
	return pipeline.not_in_kgs ? `${deals} · ${lines}` : deals
})
const deliveredHint = computed(() => {
	const deals = count(delivered.value.current.deals, __('1 deal'), __('{0} deals'))
	// said only next to a change: without deliveries before there is nothing to compare
	return delivered.value.vs_previous.pct === null
		? deals
		: `${deals} · ${__('vs previous period')}`
})
const orderHint = computed(() => {
	const orders = data.orders
	const ordered = count(orders.orders, __('1 order'), __('{0} orders'))
	return `${ordered} · ${formatKgs(orders.kgs, { short: true })}`
})

function count(number, one, many) {
	return number === 1 ? one : many.replace('{0}', number)
}

const customerCards = computed(() => {
	const customers = data.customers
	const count = (group) => (customers ? String(customers[group].count) : '')
	return [
		{
			segment: 'active',
			label: __('Active customers'),
			value: count('active'),
			hint: customers
				? __('Ordered since {0}', [formatDate(customers.active_since)]) + noTerritory.value
				: '',
		},
		{
			segment: 'new',
			label: __('Newly acquired'),
			value: count('new'),
			hint: __('First order in this period') + noTerritory.value,
		},
		{
			segment: 'potential',
			label: __('Potential customers'),
			value: count('potential'),
			hint: __('Open deal, no order yet'),
		},
	]
})
const customerColumns = [
	{ key: 'active', label: __('Active') },
	{ key: 'new', label: __('New') },
	{ key: 'potential', label: __('Potential') },
]
const orderColumns = [
	{ key: 'orders', label: __('Orders') },
	{
		key: 'kgs',
		label: __('Quantity'),
		format: (v) => formatKgs(v, { short: true }),
		title: (v) => formatKgs(v),
	},
	{ key: 'value', label: __('Value'), format: compactAmount, title: fullAmount },
]

// built once per load: ECharts redraws whenever its options object changes. The colours
// are read from the theme's CSS variables, so a change of theme builds them again.
const themeChanges = ref(0)
const themeWatch = new MutationObserver(() => themeChanges.value++)
const charts = computed(() => ({
	theme: themeChanges.value,
	stages: data.deals && stageBarsOptions(data.deals.pipeline.by_stage),
	people: data.deals && personBarsOptions(data.deals.pipeline.by_sales_person),
	delivered: data.deals && deliveredTrendOptions(data.deals.delivered),
	comparison: data.deals && comparisonOptions(data.deals.delivered.comparison),
	orders: data.orders && orderTrendOptions(data.orders),
}))

async function loadSection(key, { fresh = false } = {}) {
	const current = ++requests[key]
	loading[key] = true
	sectionErrors[key] = ''
	try {
		const result = await apiGet(`${API}.get_section`, {
			...params.value,
			section: SECTIONS[key],
			// the Refresh button reads the records again instead of the minute-old cached answer
			refresh: fresh ? 1 : '',
		})
		if (current === requests[key]) data[key] = result
	} catch (err) {
		if (current === requests[key]) sectionErrors[key] = errorMessage(err)
	} finally {
		if (current === requests[key]) loading[key] = false
	}
}

// the three sections load side by side, so a slow one never holds up the others
function loadAll() {
	for (const key of Object.keys(SECTIONS)) loadSection(key)
}

function refresh() {
	for (const key of Object.keys(SECTIONS)) loadSection(key, { fresh: true })
}

// CRM keeps this page while the user is on its other pages, so that it comes back as it was
// left: its filters, its scroll position, an open list. A deal may have changed meanwhile,
// so when CRM shows the page again the numbers are read once more, behind the ones on screen.
const stopListening = onShellMessage('pranera:shown', () => {
	if (!loadingAny.value) loadAll()
})

function retry() {
	for (const key of Object.keys(SECTIONS)) if (sectionErrors[key]) loadSection(key)
}

function setFilters(next) {
	filters.value = next
	Object.assign(data, { customers: null, deals: null, orders: null }) // skeletons, not old numbers
	// The filters live in the link. Inside CRM the router tells the shell (router.js), which
	// puts them in CRM's own address, so a copied link opens the same view.
	router.replace({ query: { ...queryFromFilters(next), ...(embedded ? { embed: '1' } : {}) } })
}

// The link changed from outside: CRM's Back or Forward went to a visit with other filters.
watch(
	() => route.query,
	(query) => {
		const next = filtersFromQuery(query)
		if (JSON.stringify(next) === JSON.stringify(filters.value)) return
		filters.value = next
		Object.assign(data, { customers: null, deals: null, orders: null })
	}
)

watch(params, () => loadAll(), { deep: true })

const personValue = (person) => person || NO_SALES_PERSON

/** `narrow`: the one bar or cell the list is for, as { stage, sales_person, period }. */
function openList(title, segment, narrow = {}) {
	Object.assign(list, { open: true, title, segment, narrow })
}
function openPerson(column, row) {
	const card = customerCards.value.find((c) => c.segment === column.key)
	openList(`${card.label} · ${personLabel(row.sales_person)}`, column.key, {
		sales_person: personValue(row.sales_person),
	})
}
function openPipelinePerson(row) {
	openList(`${__('Pipeline')} · ${personLabel(row.sales_person)}`, 'pipeline', {
		sales_person: personValue(row.sales_person),
	})
}
function openBucket(segment, row) {
	const title = segment === 'delivered' ? __('Delivered') : __('Sales Orders from deals')
	openList(`${title} · ${periodLabel(row.period, filters.value.granularity)}`, segment, {
		period: row.period,
	})
}

function goToCrm() {
	window.location.assign('/crm')
}

onBeforeUnmount(() => {
	themeWatch.disconnect()
	stopListening()
})

onMounted(async () => {
	themeWatch.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-theme', 'class'],
	})
	loadAll()
	try {
		options.value = { ...(await apiGet(`${API}.get_filter_options`)), loaded: true }
	} catch {
		// the filters stay at the date ones; the sections report API errors
	}
})
</script>
