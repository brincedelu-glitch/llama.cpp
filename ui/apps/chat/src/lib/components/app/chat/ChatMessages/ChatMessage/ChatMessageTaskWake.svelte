<script lang="ts">
	import { BellRing, Bot } from '@lucide/svelte';
	import ChatMessageActionIconsBranchingControls from '#lib/components/app/chat/ChatMessages/ChatMessageActions/ChatMessageActionIcons/ChatMessageActionIconsBranchingControls.svelte';
	import type { DatabaseMessage } from '#lib/types/index.ts';
	import { parseTaskWake } from '#lib/utils/task-wake.ts';

	interface Props {
		class?: string;
		message: DatabaseMessage;
	}

	let { class: className = '', message }: Props = $props();

	let info = $derived(parseTaskWake(message.content));
	let failed = $derived(info !== null && info.exitCode !== '0');
</script>

{#if info?.agent?.says}
	<!-- an agent talks to the model: said out loud, as between two people -->
	<div class="py-1.5 {className}" data-slot="agent-says">
		<div class="rounded-lg border border-border/60 p-3">
			<p class="flex items-center gap-2 text-caption text-muted-foreground">
				<Bot class="size-icon-sm shrink-0" />
				{info.name.replace(/^Message de /, '')}, à Gemma
			</p>
			<p class="mt-1 text-body-sm break-words whitespace-pre-wrap">{info.agent.says}</p>
		</div>
	</div>

	<ChatMessageActionIconsBranchingControls class="justify-end" />
{:else if info}
	<!-- one line; opened, the text the model got -->
	<details class="text-muted-foreground py-1.5 {className}" data-slot="task-wake">
		<summary class="flex cursor-pointer list-none items-center gap-2">
			{#if info.agent}
				<Bot class="text-muted-foreground/60 size-icon-sm shrink-0" />
			{:else}
				<BellRing class="text-muted-foreground/60 size-icon-sm shrink-0" />
			{/if}

			<span class="text-foreground/80 text-label shrink-0"
				>{info.agent ? 'Rapport' : 'Background task ended'}</span
			>

			<span class="truncate text-body-sm" title={info.name}>{info.name}</span>

			<span class={['shrink-0 text-body-sm', failed && 'text-fg-danger']}>
				{[failed && `exit code ${info.exitCode}`, info.time].filter(Boolean).join(', ')}
			</span>
		</summary>

		<pre
			class="mt-2 max-h-80 overflow-auto rounded-lg bg-muted/40 p-3 text-caption whitespace-pre-wrap">{message.content}</pre>
	</details>

	<!-- the other versions of what follows, as under any other message -->
	<ChatMessageActionIconsBranchingControls class="justify-end" />
{/if}
