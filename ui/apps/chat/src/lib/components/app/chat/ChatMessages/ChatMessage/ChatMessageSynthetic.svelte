<script lang="ts">
	import ChatMessageCwdChange from './ChatMessageCwdChange.svelte';
	import ChatMessageTaskWake from './ChatMessageTaskWake.svelte';
	import type { DatabaseMessage } from '#lib/types/index.ts';
	import { parseCwdMessage } from '#lib/utils/index.ts';
	import { parseTaskWake } from '#lib/utils/task-wake.ts';

	interface Props {
		class?: string;
		message: DatabaseMessage;
	}

	let { class: className = '', message }: Props = $props();

	// Synthetic messages render a dedicated UI, never a user bubble: a working-directory
	// change, or the end of a background task. Parse the content so the row reuses the
	// exact synthetic text (and future kinds slot in here).
	let isCwdChange = $derived(parseCwdMessage(message.content) !== null);
</script>

{#if isCwdChange}
	<ChatMessageCwdChange class={className} {message} />
{:else if parseTaskWake(message.content)}
	<ChatMessageTaskWake class={className} {message} />
{:else}
	<span class="text-muted-foreground block text-body-sm {className}">{message.content}</span>
{/if}
