<!--
	What the house runs beside the chat: the keeper, which turns the server on and off, where it
	answers, and the MCP servers while MCP is on.
-->
<script lang="ts">
	import { InsetList, InsetListRow } from '@ggml-org/llama-ui/app/sheets';
	import { Power } from '@lucide/svelte';
	import McpLogo from '#lib/components/app/misc/McpLogo.svelte';
	import { SidebarAction } from '#lib/enums/index.ts';
	import { gardienStore } from '#lib/stores/gardien.svelte.ts';
	import { uiStore } from '#lib/stores/index.ts';
	import { openGardien } from '#lib/utils/open-gardien.ts';

	const hasMcp = $derived(uiStore.isSidebarActionShown(SidebarAction.MCP_SERVERS));

	$effect(() => gardienStore.look());
</script>

{#if gardienStore.isThere || hasMcp}
	<InsetList title="Le serveur">
		{#if gardienStore.isThere}
			<InsetListRow chevron icon={Power} onclick={openGardien}>
				<span class="flex-1">Le gardien</span>
			</InsetListRow>
		{/if}

		{#if hasMcp}
			<InsetListRow chevron icon={McpLogo} onclick={() => uiStore.openMcpServers()}>
				<span class="flex-1">Serveurs MCP</span>
			</InsetListRow>
		{/if}
	</InsetList>
{/if}
