<script lang="ts">
	import MenuActionsList from './MenuActionsList.svelte';
	import * as ContextMenu from '@ggml-org/llama-ui/ui/context-menu';
	import { MenuKind } from '#lib/enums/index.ts';
	import { deviceStore } from '#lib/stores/index.ts';
	import type { MenuAction } from '#lib/types/index.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		actions: MenuAction[];
		children: Snippet;
		/** Leave right-click to the browser, e.g. while the item is being selected. */
		disabled?: boolean;
		open?: boolean;
		/** A virtual point to anchor the menu to (e.g. a long-press's touch point),
		 *  for a caller that opens it itself instead of a real right-click. */
		anchor?: { getBoundingClientRect: () => DOMRect } | null;
	}

	let {
		actions,
		anchor = null,
		children,
		disabled = false,
		open = $bindable(false)
	}: Props = $props();
</script>

<!-- the trigger takes no box of its own, so the item lays out as if unwrapped; a
     phone keeps the browser's long-press and reaches the actions from the item's
     "more actions" drawer instead, unless a caller supplies its own anchor point -->
<ContextMenu.Root bind:open>
	<ContextMenu.Trigger class="contents" disabled={disabled || deviceStore.isMobile}>
		{@render children()}
	</ContextMenu.Trigger>

	<ContextMenu.Content class="z-999999 w-48" customAnchor={anchor}>
		<MenuActionsList {actions} kind={MenuKind.CONTEXT} onClose={() => (open = false)} />
	</ContextMenu.Content>
</ContextMenu.Root>
