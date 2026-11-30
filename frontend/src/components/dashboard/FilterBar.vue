<template>
	<div class="flex flex-wrap items-center gap-2">
		<Select
			:model-value="filters.preset"
			:options="PRESETS"
			:aria-label="__('Period')"
			@update:model-value="setPreset"
		/>
		<DateRangePicker
			v-if="filters.preset === 'custom'"
			class="w-56"
			:model-value="[filters.from, filters.to]"
			:format="dateFormat"
			:placeholder="__('From – to')"
			@update:model-value="setRange"
		/>
		<TabButtons
			:model-value="filters.granularity"
			:buttons="granularities"
			@update:model-value="update({ granularity: $event })"
		/>
		<MultiSelect
			v-if="options.sales_persons.length > 1"
			class="w-52"
			:model-value="filters.persons"
			:options="options.sales_persons.map((name) => ({ label: name, value: name }))"
			:placeholder="options.sees_all ? __('All Sales Persons') : __('My team')"
			:aria-label="__('Sales Person')"
			@update:model-value="update({ persons: $event || [] })"
		/>
		<Select
			v-if="options.territories.length"
			:model-value="filters.territory"
			:options="[{ value: '', label: __('All territories') }, ...options.territories]"
			:aria-label="__('Territory')"
			@update:model-value="update({ territory: $event })"
		/>
		<Button v-if="changed" variant="ghost" :label="__('Reset')" @click="$emit('reset')" />
	</div>
</template>

<script setup>
import { computed } from 'vue'
import { Button, DateRangePicker, MultiSelect, Select, TabButtons } from 'frappe-ui'
import {
	DEFAULTS,
	GRANULARITIES,
	PRESETS,
	allowedGranularities,
	dateRange,
	granularityFor,
	presetRange,
	withAllowedGranularity,
} from '@/lib/dashboard'
import { getSite } from '@/lib/site'
import { __ } from '@/translation'

const props = defineProps({
	filters: { type: Object, required: true },
	options: { type: Object, required: true },
})
const emit = defineEmits(['change', 'reset'])

const changed = computed(
	() =>
		props.filters.preset !== DEFAULTS.preset ||
		props.filters.granularity !== granularityFor(props.filters.preset) ||
		props.filters.territory ||
		props.filters.persons.length
)

// a grouping that would draw more bars than a chart can show is switched off
const granularities = computed(() => {
	const { from, to } = dateRange(props.filters)
	const allowed = allowedGranularities(from, to)
	return GRANULARITIES.map((g) => ({ ...g, disabled: !allowed.includes(g.value) }))
})

// the date picker shows dates the way the site writes them (dd-mm-yyyy -> DD-MM-YYYY)
const dateFormat = (getSite().date_format || 'yyyy-mm-dd').toUpperCase()

function update(patch) {
	// a longer range may no longer fit the grouping that was chosen for a shorter one
	emit('change', withAllowedGranularity({ ...props.filters, ...patch }))
}

function setPreset(preset) {
	const granularity = granularityFor(preset)
	if (preset !== 'custom') return update({ preset, granularity, from: '', to: '' })
	// start the custom range from what is on screen
	update({ preset, granularity, ...presetRange(props.filters.preset) })
}

function setRange(range) {
	const [from, to] = range || []
	if (from && to) update({ from, to })
}
</script>
