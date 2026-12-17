<!--
	Mobile Settings row to pick, preview and remove a custom avatar image for the assistant's
	messages. Stored as a data: URL in settingsStore, no server upload involved.
-->
<script lang="ts">
	import { InsetList, InsetListRow } from '@ggml-org/llama-ui/app/sheets';
	import { User, X } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import { SETTINGS_KEYS } from '#lib/constants/index.ts';
	import { settingsStore } from '#lib/stores/settings/index.svelte.ts';

	const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

	let fileInput: HTMLInputElement | undefined = $state();

	let avatar = $derived(settingsStore.config[SETTINGS_KEYS.ASSISTANT_AVATAR] as string);

	function handleFileChange(event: Event) {
		const file = (event.target as HTMLInputElement).files?.[0];

		if (!file) return;

		if (!file.type.startsWith('image/')) {
			toast.error('Please choose an image file');

			return;
		}

		if (file.size > MAX_AVATAR_BYTES) {
			toast.error('Image is too large (2 MB max)');

			return;
		}

		const reader = new FileReader();

		reader.onload = () => {
			settingsStore.updateConfig(SETTINGS_KEYS.ASSISTANT_AVATAR, reader.result as string);
		};
		reader.onerror = () => {
			toast.error('Could not read that image');
		};

		reader.readAsDataURL(file);

		if (fileInput) fileInput.value = '';
	}

	function removeAvatar() {
		settingsStore.updateConfig(SETTINGS_KEYS.ASSISTANT_AVATAR, '');
	}
</script>

<InsetList title="Assistant avatar">
	<InsetListRow as="label">
		{#snippet leading()}
			<span
				class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted"
			>
				{#if avatar}
					<img src={avatar} alt="" class="size-full object-cover" />
				{:else}
					<User class="size-4 text-muted-foreground" />
				{/if}
			</span>
		{/snippet}

		{avatar ? 'Change picture' : 'Choose picture'}

		<input
			bind:this={fileInput}
			type="file"
			accept="image/*"
			class="sr-only"
			onchange={handleFileChange}
		/>
	</InsetListRow>

	{#if avatar}
		<InsetListRow icon={X} onclick={removeAvatar}>Remove picture</InsetListRow>
	{/if}
</InsetList>
