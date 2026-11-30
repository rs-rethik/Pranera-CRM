<template>
	<ol class="flex flex-col gap-1">
		<li v-for="(step, index) in steps" :key="step.stage">
			<!-- a stage opens the deals that got that far -->
			<button
				type="button"
				class="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded px-1 py-1 text-left hover:bg-surface-gray-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
				@click="$emit('open', step)"
			>
				<span class="truncate text-base text-ink-gray-8">{{ step.stage }}</span>
				<span class="text-right text-sm tabular-nums text-ink-gray-6">
					<b class="font-medium text-ink-gray-9">{{ step.reached }}</b>
					<template v-if="index < steps.length - 1">
						· {{ step.next_rate === null ? '—' : `${Math.round(step.next_rate)}%` }}
						{{ __('move on') }}
					</template>
				</span>
				<span
					class="col-span-2 block h-1.5 overflow-hidden rounded-full bg-surface-gray-2"
				>
					<span
						class="block h-full rounded-full transition-[width] duration-300"
						:style="{ width: `${width(step)}%`, background: COLORS.open }"
					/>
				</span>
			</button>
		</li>
	</ol>
</template>

<script setup>
import { COLORS } from '@/lib/dashboardCharts'
import { __ } from '@/translation'

const props = defineProps({ steps: { type: Array, required: true } })
defineEmits(['open'])

// each bar is the share of the deals that started the path
const width = (step) =>
	props.steps[0]?.reached ? (step.reached / props.steps[0].reached) * 100 : 0
</script>
