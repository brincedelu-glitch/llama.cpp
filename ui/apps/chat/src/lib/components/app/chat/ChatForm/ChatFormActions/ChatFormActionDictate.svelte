<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { LoaderCircle, Mic } from '@lucide/svelte';
	import { ICON_CLASS_DEFAULT } from '#lib/constants/index.ts';

	interface Props {
		disabled?: boolean;
		/** It is listening, or writing the last words. */
		isActive?: boolean;
		/** The browser is getting ready, maybe downloading the language. */
		isStarting?: boolean;
		onClick?: () => void;
	}

	let { disabled = false, isActive = false, isStarting = false, onClick }: Props = $props();

	const label = $derived(isActive ? 'Stop dictation' : 'Dictate');
</script>

<!-- The press leaves the focus in the message: taking it would close a phone's keyboard -->
<Tooltip.Root>
	<Tooltip.Trigger>
		<Button
			aria-pressed={isActive}
			class={[
				'group size-8 rounded-full p-0',
				isActive && !isStarting && 'matte-orb orb-danger text-white! hover:bg-transparent'
			]}
			data-slot="dictate"
			{disabled}
			onclick={onClick}
			onmousedown={(event) => event.preventDefault()}
			type="button"
			variant={isActive ? 'ghost' : 'tertiary'}
		>
			<span class="sr-only">{label}</span>

			{#if isStarting}
				<LoaderCircle class="{ICON_CLASS_DEFAULT} animate-spin" />
			{:else if isActive}
				<Mic class="{ICON_CLASS_DEFAULT} animate-pulse" />
			{:else}
				<Mic class="{ICON_CLASS_DEFAULT} stroke-muted-foreground group-hover:stroke-foreground" />
			{/if}
		</Button>
	</Tooltip.Trigger>

	<Tooltip.Content>
		<p>{label}</p>
	</Tooltip.Content>
</Tooltip.Root>
