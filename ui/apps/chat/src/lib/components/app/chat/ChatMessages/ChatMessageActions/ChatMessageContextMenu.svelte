<script lang="ts">
	import { ArrowRight, Copy, Edit, GitBranch, RefreshCw, SendHorizontal, Trash2 } from '@lucide/svelte';
	import { ContextMenuActions } from '#lib/components/app/index.ts';
	import { NATIVE_CONTEXT_MENU_SELECTOR, SHARE_ACTION } from '#lib/constants/index.ts';
	import { getChatMessageActionsContext, getChatMessageEditContext } from '#lib/contexts/index.ts';
	import { MessageRole } from '#lib/enums/index.ts';
	import { useLongPress } from '#lib/hooks/use-long-press.svelte.ts';
	import { deviceStore } from '#lib/stores/index.ts';
	import type { MenuAction } from '#lib/types/index.ts';
	import { selectWordAtPoint } from '#lib/utils/index.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		role: MessageRole.USER | MessageRole.ASSISTANT;
		children: Snippet;
		disabled?: boolean;
		onRegenerate?: () => void;
		onContinue?: () => void;
	}

	let { children, disabled = false, onContinue, onRegenerate, role }: Props = $props();

	const messageActions = getChatMessageActionsContext();
	const editCtx = getChatMessageEditContext();

	/** Driven by a tap on the row (desktop right-click) or by the phone's own long hold. */
	let open = $state(false);

	// a short hold (700ms) opens the menu on a phone; a hold still resting at 2s drops the
	// menu for a word selection instead, so the reader can still reach selection handles
	const longPress = useLongPress({
		enabled: () => deviceStore.isMobile && !disabled,
		longPressMs: 700,
		onLongPress: () => (open = true),
		onSelectionFallback: (x, y) => {
			open = false;
			selectWordAtPoint(x, y);
		},
		selectionHoldMs: 2000
	});

	// the same actions as the message's action icons
	let actions = $derived<MenuAction[]>([
		{ icon: Copy, label: 'Copy', onclick: messageActions.copy },
		{ icon: Edit, label: 'Edit', onclick: editCtx.startEdit },
		...(editCtx.resend ? [{ icon: SendHorizontal, label: 'Resend', onclick: editCtx.resend }] : []),
		...(role === MessageRole.ASSISTANT && onRegenerate
			? [{ icon: RefreshCw, label: 'Regenerate', onclick: () => onRegenerate() }]
			: []),
		...(role === MessageRole.ASSISTANT && onContinue
			? [{ icon: ArrowRight, label: 'Continue', onclick: () => onContinue() }]
			: []),
		...(messageActions.forkConversation
			? [
					{
						icon: GitBranch,
						label: 'Fork conversation',
						onclick: () => messageActions.setShowForkDialog(true)
					}
				]
			: []),
		...(messageActions.share ? [{ ...SHARE_ACTION, onclick: messageActions.share }] : []),
		{
			icon: Trash2,
			label: 'Delete',
			onclick: messageActions.requestDelete,
			separator: true,
			variant: 'destructive'
		}
	]);

	// Selected text, links, media, code and fields keep the browser's menu: the
	// right-click stops here, before the context menu trigger around it sees it.
	function keepNativeMenu(event: MouseEvent) {
		const selection = window.getSelection();
		// only a selection inside this message counts, not one left elsewhere on the page
		const hasSelection =
			!!selection?.toString().trim() && selection.containsNode(event.currentTarget as Node, true);
		const target = event.target instanceof Element ? event.target : null;

		if (hasSelection || target?.closest(NATIVE_CONTEXT_MENU_SELECTOR)) {
			event.stopPropagation();
		}
	}
</script>

<ContextMenuActions {actions} {disabled} bind:open>
	<div
		class="contents"
		oncontextmenu={longPress.handleContextMenu}
		oncontextmenucapture={keepNativeMenu}
		onclickcapture={longPress.handleClickCapture}
		onpointercancel={longPress.handlePointerEnd}
		onpointerdown={longPress.handlePointerDown}
		onpointermove={longPress.handlePointerMove}
		onpointerup={longPress.handlePointerEnd}
	>
		{@render children()}
	</div>
</ContextMenuActions>
