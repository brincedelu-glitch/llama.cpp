<!--
	A file the model sent: its name, its size, a key to download it, and the picture itself when it
	is one. It stands in the reply, outside the tool call that sent it, which may be folded.
-->
<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Download, File, LoaderCircle } from '@lucide/svelte';
	import { HarnessService } from '#lib/services/harness.service.ts';
	import { formatFileSize } from '#lib/utils/index.ts';
	import type { SentFile } from '#lib/utils/sent-file.ts';
	import { onDestroy } from 'svelte';

	interface Props {
		conversationId: string;
		file: SentFile;
	}

	let { conversationId, file }: Props = $props();

	/** The pictures a browser shows; an SVG shown this way runs no script. */
	const PICTURE_TYPES: Record<string, string> = {
		avif: 'image/avif',
		bmp: 'image/bmp',
		gif: 'image/gif',
		jpeg: 'image/jpeg',
		jpg: 'image/jpeg',
		png: 'image/png',
		svg: 'image/svg+xml',
		webp: 'image/webp'
	};
	/** Past it, the picture is not fetched before it is asked for. */
	const PREVIEW_MAX_BYTES = 20 * 1024 * 1024;
	/** A phone may still be reading the file when the click returns. */
	const RELEASE_AFTER_MS = 60_000;

	const pictureType = $derived(PICTURE_TYPES[file.name.split('.').at(-1)?.toLowerCase() ?? '']);

	let failure = $state('');
	let isBusy = $state(false);
	let isLarge = $state(false);
	let preview = $state('');

	const read = () => HarnessService.sentFile(conversationId, file.id);

	$effect(() => {
		if (!pictureType || file.size > PREVIEW_MAX_BYTES) return;

		let isStale = false;

		void read()
			.then((blob) => {
				if (!isStale) preview = URL.createObjectURL(new Blob([blob], { type: pictureType }));
			})
			.catch(() => {});

		return () => {
			isStale = true;
		};
	});

	onDestroy(() => preview && URL.revokeObjectURL(preview));

	async function download() {
		failure = '';
		isBusy = true;

		try {
			const link = document.createElement('a');
			// an Android app can't save a blob of the page: its downloader needs a real address
			const isInApp = / wv\)/.test(navigator.userAgent);
			const url = isInApp
				? await HarnessService.sentFileLink(conversationId, file.id)
				: URL.createObjectURL(await read());

			link.href = url;
			link.download = file.name;
			document.body.append(link);
			link.click();
			link.remove();

			if (!isInApp) setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS);
		} catch (error) {
			failure = error instanceof Error ? error.message : String(error);
		} finally {
			isBusy = false;
		}
	}
</script>

<div
	class="my-1 w-full max-w-md overflow-hidden rounded-xl border border-border/60 bg-muted-foreground/5"
	data-slot="sent-file"
>
	{#if preview}
		<button
			aria-label={isLarge ? 'Réduire l’image' : 'Agrandir l’image'}
			class="block w-full"
			onclick={() => (isLarge = !isLarge)}
			type="button"
		>
			<img
				alt={file.name}
				class={['mx-auto w-full object-contain', !isLarge && 'max-h-72']}
				src={preview}
			/>
		</button>
	{/if}

	<div class="flex items-center gap-3 px-3 py-2.5">
		<File class="size-5 shrink-0 text-muted-foreground" />

		<div class="min-w-0 flex-1">
			<p class="truncate text-body-sm font-medium" title={file.name}>{file.name}</p>

			<p class={['text-caption', failure ? 'text-fg-danger' : 'text-muted-foreground']}>
				{failure || formatFileSize(file.size)}
			</p>
		</div>

		<Button
			class="shrink-0 rounded-full max-md:h-9"
			disabled={isBusy}
			onclick={download}
			size="sm"
			type="button"
			variant="secondary"
		>
			{#if isBusy}
				<LoaderCircle class="animate-spin" />
			{:else}
				<Download />
			{/if}

			Télécharger
		</Button>
	</div>
</div>
