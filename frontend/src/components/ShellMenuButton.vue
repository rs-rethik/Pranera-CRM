<template>
	<!-- CRM's mobile layout has its menu button in the header bar. This page's own header is
	     there in place of that bar, so it carries the button: the shell opens CRM's menu. -->
	<Button
		v-if="crmMenu"
		class="size-7 shrink-0"
		variant="ghost"
		icon="lucide-menu"
		:aria-label="__('Menu')"
		@click="toShell({ type: 'pranera:open-menu' })"
	/>
</template>

<script setup>
import { Button } from 'frappe-ui'
import { crmMenu, toShell } from '@/lib/embed'
import { __ } from '@/translation'
</script>
