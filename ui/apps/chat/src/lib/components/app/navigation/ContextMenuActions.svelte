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
		/** Keeps the native trigger live on a phone, for a caller that drives its own
		 *  touch gesture (a synthetic contextmenu event) instead of the drawer pattern. */
		allowNativeOnMobile?: boolean;
	}

	let {
		actions,
		allowNativeOnMobile = false,
		children,
		disabled = false,
		open = $bindable(false)
	}: Props = $props();
</script>

<!-- the trigger takes no box of its own, so the item lays out as if unwrapped; a
     phone keeps the browser's long-press and reaches the actions from the item's
     "more actions" drawer instead (unless allowNativeOnMobile lets a caller drive its
     own gesture, which needs the native trigger live to get positioned at the touch) -->
<ContextMenu.Root bind:open>
	<ContextMenu.Trigger
		class="contents"
		disabled={disabled || (deviceStore.isMobile && !allowNativeOnMobile)}
	>
		{@render children()}
	</ContextMenu.Trigger>

	<ContextMenu.Content class="z-999999 w-48">
		<MenuActionsList {actions} kind={MenuKind.CONTEXT} onClose={() => (open = false)} />
	</ContextMenu.Content>
</ContextMenu.Root>
