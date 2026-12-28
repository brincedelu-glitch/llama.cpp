<script lang="ts">
	import ChatMessageTts from './ChatMessageActions/ChatMessageTts/ChatMessageTts.svelte';
	import { ChevronUp } from '@lucide/svelte';
	import { CollapsibleContentBlock, MarkdownContent } from '#lib/components/app/index.ts';
	import { REASONING_SCROLL_AT_BOTTOM_THRESHOLD_PX, SETTINGS_KEYS } from '#lib/constants/index.ts';
	import { AgenticSectionType } from '#lib/enums/index.ts';
	import { settingsStore } from '#lib/stores/index.ts';
	import type { AgenticSection, DatabaseMessageExtra } from '#lib/types/index.ts';
	import { tick } from 'svelte';

	interface Props {
		section: AgenticSection;
		open: boolean;
		isStreaming: boolean;
		hasReasoningError?: boolean;
		attachments?: DatabaseMessageExtra[];
		onToggle?: () => void;
	}

	let {
		attachments,
		hasReasoningError = false,
		isStreaming,
		onToggle,
		open,
		section
	}: Props = $props();

	const fullHeightBlocks = $derived(
		Boolean(settingsStore.config[SETTINGS_KEYS.FULL_HEIGHT_BLOCKS])
	);

	const currentConfig = settingsStore.config;

	const REASONING_HEADER = 'Reasoning';
	const REASONING_HEADER_PENDING = 'Reasoning...';
	const REASONING_SUBTITLE_ERROR = 'Error';
	const REASONING_SUBTITLE_CANCELLED = 'Cancelled';

	const isPending = $derived(section.type === AgenticSectionType.REASONING_PENDING);
	const title = $derived(isPending && isStreaming ? REASONING_HEADER_PENDING : REASONING_HEADER);
	const subtitle = $derived.by(() => {
		if (isPending && !isStreaming) {
			return hasReasoningError ? REASONING_SUBTITLE_ERROR : REASONING_SUBTITLE_CANCELLED;
		}

		if (section.wasInterrupted) {
			return hasReasoningError ? REASONING_SUBTITLE_ERROR : REASONING_SUBTITLE_CANCELLED;
		}

		return isStreaming ? '' : undefined;
	});
	const shimmerTitle = $derived(isPending && isStreaming);

	let scrollEl: HTMLDivElement | undefined = $state();
	let blockEl: HTMLDivElement | undefined = $state();

	/** Folds from the bottom, and brings the title back when it was above the screen. */
	async function handleFold() {
		onToggle?.();
		await tick();

		if (blockEl && blockEl.getBoundingClientRect().top < 0)
			blockEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
	}

	const SCROLL_BOTTOM_THRESHOLD_PX = REASONING_SCROLL_AT_BOTTOM_THRESHOLD_PX;

	let userScrolledUp = $state(false);
	let lastScrollTop = 0;
	let pendingFrame: number | null = null;

	function isAtBottom(): boolean {
		if (!scrollEl) return false;

		return (
			scrollEl.scrollHeight - scrollEl.clientHeight - scrollEl.scrollTop <=
			SCROLL_BOTTOM_THRESHOLD_PX
		);
	}

	function scrollToBottomOnFrame() {
		if (pendingFrame !== null || !scrollEl || userScrolledUp) return;

		pendingFrame = requestAnimationFrame(() => {
			pendingFrame = null;

			// User may scroll between scheduling and paint.
			if (scrollEl && !userScrolledUp) {
				scrollEl.scrollTop = scrollEl.scrollHeight;
			}
		});
	}

	function handleScrollEvent() {
		if (!scrollEl) return;

		const isScrollingUp = scrollEl.scrollTop < lastScrollTop;

		if (isScrollingUp) {
			userScrolledUp = true;
		} else if (isAtBottom()) {
			userScrolledUp = false;
		}

		lastScrollTop = scrollEl.scrollTop;
	}

	$effect(() => {
		void section.content;

		if (!scrollEl || !isPending || !isStreaming) return;

		scrollToBottomOnFrame();
	});

	$effect(() => {
		// Layout shifts that don't change section.content (markdown re-parse,
		// syntax-highlight settle, image loads).
		if (!scrollEl || !isPending || !isStreaming) return;

		const observer = new MutationObserver(() => scrollToBottomOnFrame());

		observer.observe(scrollEl, {
			characterData: true,
			childList: true,
			subtree: true
		});

		return () => observer.disconnect();
	});

	$effect(() => {
		// Pin to bottom at the start of each round.
		if (!isPending) {
			userScrolledUp = false;
			lastScrollTop = 0;
		}
	});
</script>

<div bind:this={blockEl} class="relative">
	<!-- outside the header, which is a button of its own; the reply has its voice under it -->
	{#if section.content.trim() && !(isPending && isStreaming)}
		<!-- beside the arrow that folds the block: there while it is open, and under a mouse -->
		<div
			class={['absolute top-0 z-10 flex h-7 items-center md:right-8', open ? 'right-8' : 'right-0']}
			data-slot="reasoning-tts"
		>
			<ChatMessageTts label="Read the reasoning aloud" text={section.content} />
		</div>
	{/if}
	<CollapsibleContentBlock
		class="my-2"
		{onToggle}
		{open}
		pinnedChevron
		{shimmerTitle}
		{subtitle}
		{title}
	>
		<div
			bind:this={scrollEl}
			class={['reasoning-content wrap-anywhere', !fullHeightBlocks && 'is-clamped']}
			onscroll={handleScrollEvent}
		>
			{#if currentConfig.renderThinkingAsMarkdown}
				<MarkdownContent {attachments} class="text-muted-foreground" content={section.content} />
			{:else}
				<div
					class="text-body-sm leading-relaxed wrap-break-word whitespace-pre-wrap text-muted-foreground"
				>
					{section.content}
				</div>
			{/if}
		</div>

		{#if onToggle}
			<button
				aria-label="Replier le raisonnement"
				class="mt-1 flex w-full cursor-pointer items-center justify-center rounded-md py-1 text-muted-foreground/60 hover:bg-muted/50 hover:text-foreground"
				data-slot="reasoning-fold"
				onclick={handleFold}
				title="Replier"
				type="button"
			>
				<ChevronUp class="size-4" />
			</button>
		{/if}
	</CollapsibleContentBlock>
</div>

<style>
	.reasoning-content.is-clamped {
		/* page zoom shrinks the viewport, keep the box inside it */
		max-height: min(28rem, 50dvh);
		overflow-y: auto;
		scrollbar-gutter: stable;
		padding-right: 0.25rem;
	}
</style>
