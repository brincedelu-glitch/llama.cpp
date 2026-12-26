<script lang="ts">
	// Every file of the open conversation, by message, the latest first.
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import ChatAttachmentsList from '#lib/components/app/chat/ChatAttachments/ChatAttachmentsList/ChatAttachmentsList.svelte';
	import { MessageRole } from '#lib/enums/index.ts';
	import { conversationFilesStore as store } from '#lib/stores/conversation-files.svelte.ts';

	const WHO: Partial<Record<string, string>> = {
		[MessageRole.TOOL]: 'Un outil',
		[MessageRole.USER]: 'Toi'
	};
	const when = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
</script>

<Dialog.Root bind:open={store.open}>
	<Dialog.Content
		class="max-h-[calc(100dvh-4rem)] md:w-[calc(100vw-4rem)]! md:max-w-2xl!"
		variant="panel"
	>
		<Dialog.Header variant="bar">
			<Dialog.Title>Pièces jointes ({store.count})</Dialog.Title>
		</Dialog.Header>

		<Dialog.Description class="sr-only">
			Les fichiers de cette conversation, les derniers d'abord
		</Dialog.Description>

		<Dialog.Body class="grid content-start gap-6">
			{#each store.groups.toReversed() as { files, message } (message.id)}
				<section class="grid justify-items-start gap-2">
					<h3 class="text-caption text-muted-foreground">
						{WHO[message.role] ?? 'Le modèle'}, {when.format(message.timestamp)}
					</h3>

					<ChatAttachmentsList
						attachments={files}
						class="[&>div]:justify-start"
						conversationGallery
						readonly
					/>
				</section>
			{:else}
				<p class="text-body-sm text-muted-foreground">Aucun fichier dans cette conversation.</p>
			{/each}
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>
