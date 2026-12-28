<script lang="ts">
	import type { Component } from 'svelte';

	interface Props {
		IconComponent: Component;
		/** Said in place of the usual words. */
		note?: string;
	}

	let { IconComponent, note = 'Preview not available for this file type' }: Props = $props();
</script>

<div class="flex flex-1 items-center justify-center p-8">
	<div class="text-center">
		<IconComponent class="mx-auto mb-4 size-16 text-white/50" />

		<p class="text-white/70 [overflow-wrap:anywhere]">{note}</p>
	</div>
</div>
