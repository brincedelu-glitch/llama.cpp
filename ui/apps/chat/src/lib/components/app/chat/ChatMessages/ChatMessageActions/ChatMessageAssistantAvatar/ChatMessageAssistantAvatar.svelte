<!--
	The assistant's custom picture (set in Settings), shown as a round thumbnail next to its
	messages. Click opens it full size in a dialog, with its own close button. Renders nothing
	when no picture is set.
-->
<script lang="ts">
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';

	interface Props {
		src: string;
	}

	let { src }: Props = $props();

	let open = $state(false);
</script>

<button
	type="button"
	class="size-10 shrink-0 cursor-zoom-in overflow-hidden rounded-full"
	onclick={() => (open = true)}
	aria-label="Open avatar picture"
>
	<img {src} alt="" class="size-full object-cover" />
</button>

<Dialog.Root bind:open>
	<Dialog.Content
		class="flex max-h-[calc(100vh-4rem)] items-center justify-center p-0"
		showCloseButton
		variant="panel"
	>
		<img {src} alt="" class="max-h-[80vh] max-w-full rounded-lg object-contain" />
	</Dialog.Content>
</Dialog.Root>
