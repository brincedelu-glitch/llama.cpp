<script lang="ts">
	// A list of the workshop behind its title: closed, it takes one line.
	import { ChevronRight } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
		count: number;
		title: string;
	}

	let { children, count, title }: Props = $props();
</script>

<details class="group/drawer shrink-0" data-slot="atelier-drawer">
	<summary
		class="flex cursor-pointer list-none items-center gap-1 rounded-md py-1 text-label hover:bg-muted/50"
	>
		{title} ({count})
		<ChevronRight
			class="ml-auto size-icon-sm shrink-0 text-muted-foreground/60 transition-transform group-open/drawer:rotate-90"
		/>
	</summary>

	<div class="flex max-h-72 flex-col gap-1 overflow-y-auto pt-1">{@render children()}</div>
</details>
