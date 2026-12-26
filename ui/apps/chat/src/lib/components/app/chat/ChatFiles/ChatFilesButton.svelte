<script lang="ts">
	// How many files the conversation has; opens the dialog that shows them.
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import { Paperclip } from '@lucide/svelte';
	import { CHAT_FORM_CONTROL_TEXT_CLASS } from '#lib/constants/index.ts';
	import { conversationFilesStore as store } from '#lib/stores/conversation-files.svelte.ts';
</script>

<button
	class={buttonVariants({ class: CHAT_FORM_CONTROL_TEXT_CLASS, size: 'xs', variant: 'ghost' })}
	data-slot="chat-files"
	onclick={() => (store.open = true)}
	title="Voir les pièces jointes de cette conversation"
	type="button"
>
	<Paperclip class="size-icon-xs" />

	{store.count} {store.count > 1 ? 'pièces jointes' : 'pièce jointe'}
</button>
