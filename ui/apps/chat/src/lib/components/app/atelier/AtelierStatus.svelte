<script lang="ts">
	import { agenticStore, chatStore, conversationsStore } from '#lib/stores/index.ts';

	const id = $derived(conversationsStore.activeConversation?.id ?? '');
	const isRunning = $derived(chatStore.isLoading || (id !== '' && agenticStore.isRunning(id)));
</script>

<span class="flex items-center gap-1.5 text-caption font-normal text-muted-foreground" role="status">
	<span class={['size-1.5 rounded-full', isRunning ? 'animate-pulse bg-foreground' : 'bg-muted-foreground/40']}></span>

	{isRunning ? 'Au travail' : 'Au repos'}
</span>
