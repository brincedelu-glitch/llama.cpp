<script lang="ts">
	import * as DialogUI from '@ggml-org/llama-ui/ui/dialog';
	import { X } from '@lucide/svelte';
	import { ChatAttachmentsPreview } from '#lib/components/app/index.ts';
	import { KeyboardKey } from '#lib/enums/index.ts';
	import { Dialog } from 'bits-ui';

	interface Props {
		open: boolean;
		uploadedFiles?: ChatUploadedFile[];
		attachments?: DatabaseMessageExtra[];
		activeModelId?: string;
		previewFocusIndex?: number;
	}

	let {
		activeModelId,
		attachments = [],
		open = $bindable(false),
		previewFocusIndex = 0,
		uploadedFiles = []
	}: Props = $props();

	/** What a click leaves open: the file itself and the controls. All the rest is the outside. */
	const KEEPS_OPEN = 'img, video, audio, button, a, [data-preview-keep]';

	let pressedOutside = false;

	function handleClose() {
		open = false;
	}

	const isOutside = (event: Event) =>
		event.target instanceof Element && !event.target.closest(KEEPS_OPEN);

	function handlePress(event: PointerEvent) {
		pressedOutside = isOutside(event);
	}

	// pressed and released outside: a selection that ends there does not count
	function handleClick(event: MouseEvent) {
		if (pressedOutside && isOutside(event)) handleClose();
	}

	$effect(() => {
		if (!open) return;

		function handleKeyDown(event: KeyboardEvent) {
			const target = event.target as HTMLElement;

			if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

			switch (event.key) {
				case KeyboardKey.ARROW_LEFT:
					event.preventDefault();
					event.stopPropagation();

					document.dispatchEvent(new CustomEvent('chat-attachments-nav', { detail: -1 }));

					break;
				case KeyboardKey.ARROW_RIGHT:
					event.preventDefault();
					event.stopPropagation();

					document.dispatchEvent(new CustomEvent('chat-attachments-nav', { detail: 1 }));

					break;
				case KeyboardKey.SPACE:
					event.preventDefault();
					event.stopPropagation();

					document.dispatchEvent(new CustomEvent('chat-attachments-nav', { detail: 1 }));

					break;
			}
		}

		document.addEventListener('keydown', handleKeyDown);

		return () => document.removeEventListener('keydown', handleKeyDown);
	});
</script>

<Dialog.Root bind:open>
	<Dialog.Portal>
		<DialogUI.Overlay class="bg-black/85" style="z-index: 1000" />

		<Dialog.Content
			class="fixed inset-0 z-1000 flex flex-col pt-safe pb-safe bg-transparent! shadow-none! backdrop-filter-none! outline-none"
			onclick={handleClick}
			onpointerdown={handlePress}
		>
			<Dialog.Close
				aria-label="Close"
				class="absolute top-safe-4 right-4 z-10 cursor-pointer text-white hover:text-gray-400"
				onclick={handleClose}
			>
				<X class="size-4" />
			</Dialog.Close>

			<ChatAttachmentsPreview
				{activeModelId}
				{attachments}
				class="min-h-0 flex-1"
				{previewFocusIndex}
				{uploadedFiles}
			/>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
