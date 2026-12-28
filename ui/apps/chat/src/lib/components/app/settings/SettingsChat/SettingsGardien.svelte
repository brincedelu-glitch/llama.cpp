<!--
	The way to the keeper's page, which turns the server on and off, shows its logs and updates the
	harness (a small program of its own on the PC, on a port of its own). Only shown where it answers.
-->
<script lang="ts">
	import { InsetList, InsetListRow } from '@ggml-org/llama-ui/app/sheets';
	import { Power } from '@lucide/svelte';
	import { onMount } from 'svelte';

	const PORT = 8070;

	let isThere = $state(false);

	const url = () => `http://${location.hostname}:${PORT}/`;

	onMount(() => {
		// another port is another origin: whether it answers is all this page may know, and needs
		fetch(`${url()}etat`, { cache: 'no-store', mode: 'no-cors' }).then(
			() => (isThere = true),
			() => {}
		);
	});

	const go = () => location.assign(`${url()}?rester=1`);
</script>

{#if isThere}
	<InsetList title="Le serveur">
		<InsetListRow chevron icon={Power} onclick={go}>
			<span class="flex-1">Le gardien</span>
		</InsetListRow>
	</InsetList>
{/if}
