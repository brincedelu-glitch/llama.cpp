<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { ChatForm, DialogConfirmation } from '#lib/components/app/index.ts';
	import { SYSTEM_MESSAGE_PLACEHOLDER } from '#lib/constants/index.ts';
	import { MessageRole } from '#lib/enums/index.ts';
	import { useDraftMessages } from '#lib/hooks/use-draft-messages.svelte.ts';
	import {
		chatStore,
		contextStatsStore,
		conversationsStore,
		deviceStore,
		serverStore
	} from '#lib/stores/index.ts';
	import { placeStore } from '#lib/stores/place.svelte.ts';
	import type { DatabaseMessageExtra } from '#lib/types/index.ts';
	import { HEAVY_TOKENS, mayBeHeavy, textFiles, weigh } from '#lib/utils/heavy-message.ts';
	import { hapticTap, shouldTypeToFocus } from '#lib/utils/index.ts';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, tick, untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	interface Props {
		class?: string;
		disabled?: boolean;
		/** An attachment is on its way (a mentioned file being read): sending waits for it. */
		isAttaching?: boolean;
		isLoading?: boolean;
		onFileRemove?: (fileId: string) => void;
		onFileMention?: (path: string) => void;
		onFileUpload?: (files: File[]) => void;
		/** Files picked for the folder the model works in. */
		onWorkshopFiles?: (files: File[]) => void;
		/** The message being written, on each change. Not the system message edited in its place. */
		onMessageChange?: (message: string) => void;
		onSend?: (
			message: string,
			files?: ChatUploadedFile[],
			attachments?: DatabaseMessageExtra[]
		) => Promise<boolean>;
		onStop?: () => void;
		uploadedFiles?: ChatUploadedFile[];
	}

	let {
		class: className,
		disabled = false,
		isAttaching = false,
		isLoading = false,
		onFileMention,
		onFileRemove,
		onFileUpload,
		onMessageChange,
		onSend,
		onStop,
		onWorkshopFiles,
		uploadedFiles = $bindable([])
	}: Props = $props();

	let chatFormRef: ChatForm | undefined = $state(undefined);

	let formWrapperEl: HTMLDivElement | undefined = $state();
	let chatId = $derived(page.params.id as string | undefined);

	$effect(() => {
		if (!formWrapperEl) return;

		const formEl = formWrapperEl.querySelector('form') as HTMLElement | null;

		if (!formEl) return;

		// Every write restyles the whole conversation, so it happens only when the rounded height
		// changes, on the chat screen around the last assistant message that reads it, and in the
		// next frame: written from this observer, the stick-to-bottom's observer reading the page
		// height right after would force that restyle and a layout on the spot
		const heightTarget = formEl.closest<HTMLElement>('.chat-screen') ?? document.documentElement;

		let heightFrame: number | null = null;
		let lastFormHeight = -1;

		const updateHeight = () => {
			heightFrame = null;

			const height = Math.round(formEl.getBoundingClientRect().height);

			if (height === lastFormHeight) return;

			lastFormHeight = height;
			heightTarget.style.setProperty('--chat-form-height', `${height}px`);
		};

		updateHeight();

		const resizeObserver = new ResizeObserver(() => {
			heightFrame ??= requestAnimationFrame(updateHeight);
		});

		resizeObserver.observe(formEl);

		return () => {
			resizeObserver.disconnect();

			if (heightFrame !== null) cancelAnimationFrame(heightFrame);

			heightTarget.style.removeProperty('--chat-form-height');
		};
	});
	$effect(() => {
		const text = message;

		if (!isSystemMode) untrack(() => onMessageChange?.(text));
	});

	let hasLoadingAttachments = $derived(isAttaching || uploadedFiles.some((f) => f.isLoading));
	let message = $state('');
	// attachments already processed for sending, e.g. those of a queued message handed back
	let attachments = $state<DatabaseMessageExtra[]>([]);
	let previousIsLoading = $derived(isLoading);

	let isSystemMode = $state(false);
	let stashedDraft = $state<{ files: ChatUploadedFile[]; message: string } | null>(null);

	const { clearDraft } = useDraftMessages({
		getAttachments: () => attachments,
		getChatId: () => chatId,
		getFiles: () => (isSystemMode ? (stashedDraft?.files ?? []) : uploadedFiles),
		getMessage: () => (isSystemMode ? (stashedDraft?.message ?? '') : message),
		setAttachments: (a) => (attachments = a),
		setFiles: (f) => (uploadedFiles = f),
		setMessage: (m) => (message = m)
	});

	function handleFilesAdd(files: File[]) {
		onFileUpload?.(files);
	}

	// a message heavy enough to crowd the model's memory: the user says what to do with it
	let heavy = $state<{ percent: number | null; tokens: number } | null>(null);
	let isWeighing = false;

	const count = (n: number) => n.toLocaleString('fr-FR');

	async function isTooHeavy(): Promise<boolean> {
		const tokens = await weigh(message, uploadedFiles, contextStatsStore.activeModelId);
		const total = contextStatsStore.contextTotal;

		if (tokens < HEAVY_TOKENS) return false;

		// whether there is a folder to put it in, which the dialog offers
		if (!placeStore.state) await placeStore.read();

		heavy = { percent: total ? Math.round((tokens / total) * 100) : null, tokens };

		return true;
	}

	/** The long text goes to the folder the model works in; the user then adds what to do with it. */
	function putHeavyInWorkshop() {
		heavy = null;

		const texts = textFiles(uploadedFiles);
		const files = texts.map(({ file, name }) => new File([file], name, { type: file.type }));

		uploadedFiles = uploadedFiles.filter((file) => !texts.includes(file));

		if (mayBeHeavy(message, [])) {
			files.push(new File([message], 'message.txt', { type: 'text/plain' }));
			message = '';
		}

		onWorkshopFiles?.(files);
		toast.info('Dis-lui maintenant quoi chercher dedans, puis envoie.');
	}

	async function handleSubmit() {
		if (isSystemMode) return handleSystemSubmit();

		// nearly every message: sent in the same task as the tap
		if (!mayBeHeavy(message, uploadedFiles)) return send();

		if (isWeighing) return;

		isWeighing = true;

		try {
			if (await isTooHeavy()) return;
		} finally {
			isWeighing = false;
		}

		return send();
	}

	async function send() {
		if (
			(!message.trim() && uploadedFiles.length === 0 && attachments.length === 0) ||
			disabled ||
			hasLoadingAttachments ||
			// typing is fine while the server connects, sending waits for it
			serverStore.isConnecting
		)
			return;

		if (!chatFormRef?.checkModelSelected()) return;

		// the message goes: a phone confirms it by feel. Before any await, so it still runs inside
		// the tap or keypress that sent it, which iOS needs to play the tick
		hapticTap();

		const messageToSend = message.trim();
		const filesToSend = [...uploadedFiles];
		const attachmentsToSend = [...attachments];

		message = '';
		uploadedFiles = [];
		attachments = [];
		clearDraft();

		// called in the same task: the page still sees the form as it was sent (expanded or not)
		let success = false;

		try {
			success = (await onSend?.(messageToSend, filesToSend, attachmentsToSend)) ?? false;
		} catch (error) {
			console.error('Failed to send message:', error);
			toast.error('Failed to send the message, your draft was restored');
		}

		if (!success) {
			message = messageToSend;
			uploadedFiles = filesToSend;
			attachments = attachmentsToSend;
			await tick();
			chatFormRef?.expandForMessage();
		}
	}

	// The form itself turns into the system message editor, whether or not the conversation
	// shows its system message

	function handleSystemPromptClick() {
		const existing = conversationsStore.activeMessages.find((m) => m.role === MessageRole.SYSTEM);

		stashedDraft = { files: uploadedFiles, message };
		const current = conversationsStore.activeConversation
			? existing?.content
			: chatStore.pendingSystemMessage;

		message = current && current !== SYSTEM_MESSAGE_PLACEHOLDER ? current : '';
		uploadedFiles = [];
		isSystemMode = true;
		void tick().then(() => chatFormRef?.focus());
	}

	function exitSystemMode(restoreDraft: boolean) {
		isSystemMode = false;

		if (restoreDraft && stashedDraft) {
			message = stashedDraft.message;
			uploadedFiles = stashedDraft.files;
		}

		stashedDraft = null;
		void tick().then(() => chatFormRef?.focus());
	}

	async function handleSystemSubmit() {
		const content = message.trim();

		if (!content) return;

		const draft = stashedDraft ?? { files: [], message: '' };

		isSystemMode = false;
		stashedDraft = null;
		message = draft.message;
		uploadedFiles = draft.files;

		await chatStore.saveSystemPrompt(content);
	}

	function handleUploadedFileRemove(fileId: string) {
		onFileRemove?.(fileId);
	}

	export function openWorkingDirectoryPicker() {
		chatFormRef?.openWorkingDirectoryPicker();
	}

	// Auto-focus must not steal focus already claimed elsewhere (e.g. the system
	// message editor opened just before a navigation)
	function focusFormUnlessCaptured() {
		const active = document.activeElement;

		if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) return;

		chatFormRef?.focus();
	}

	// Typing while nothing takes text starts the message: focused during keydown, the
	// character the key types lands in the form
	function handleWindowKeydown(event: KeyboardEvent) {
		if (isSystemMode && event.key === 'Escape') {
			exitSystemMode(true);

			return;
		}

		if (disabled || deviceStore.isMobile || !shouldTypeToFocus(event)) return;

		chatFormRef?.focus();
	}

	onMount(() => {
		if (!deviceStore.isMobile) {
			setTimeout(focusFormUnlessCaptured, 100);
		}
	});

	afterNavigate((navigation) => {
		if (navigation?.from != null && !deviceStore.isMobile) {
			setTimeout(focusFormUnlessCaptured, 100);
		}
	});

	$effect(() => {
		if (previousIsLoading && !isLoading) {
			setTimeout(focusFormUnlessCaptured, 10);
		}

		previousIsLoading = isLoading;
	});
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div bind:this={formWrapperEl} class="chat-screen-form-wrapper">
	<ChatForm
		bind:this={chatFormRef}
		bind:uploadedFiles
		bind:value={message}
		attachments={isSystemMode ? [] : attachments}
		class="mx-auto max-w-3xl {className}"
		{disabled}
		expandable
		{isLoading}
		onAttachmentRemove={(index) => (attachments = attachments.filter((_, i) => i !== index))}
		onFileMention={isSystemMode ? undefined : onFileMention}
		onFilesAdd={handleFilesAdd}
		onWorkshopFilesAdd={onWorkshopFiles}
		{onStop}
		onSubmit={handleSubmit}
		onSystemModeExit={() => exitSystemMode(true)}
		onSystemPromptClick={handleSystemPromptClick}
		onUploadedFileRemove={handleUploadedFileRemove}
		placeholder={isSystemMode ? 'System message...' : undefined}
		showBackgroundTasks
		systemMode={isSystemMode}
	/>
</div>

<!-- without the folder there is nowhere else to put it: the only other way is to send it -->
<DialogConfirmation
	cancelText="Annuler"
	confirmText={placeStore.state ? 'Déposer dans l’atelier' : 'Envoyer quand même'}
	description={heavy
		? `Il fait ${count(heavy.tokens)} tokens${heavy.percent === null ? '' : `, soit ${heavy.percent} % de sa mémoire`}, et ils y resteront pour toute la suite de la conversation.${placeStore.state ? ' Dans l’atelier, le modèle peut fouiller dedans sans tout avaler.' : ''}`
		: ''}
	onCancel={() => (heavy = null)}
	onConfirm={() => {
		if (placeStore.state) return putHeavyInWorkshop();

		heavy = null;
		void send();
	}}
	open={heavy !== null}
	title="Ce message est énorme"
>
	{#if placeStore.state}
		<Button
			class="self-start"
			onclick={() => {
				heavy = null;
				void send();
			}}
			size="sm"
			variant="ghost"
		>
			Envoyer quand même
		</Button>
	{/if}
</DialogConfirmation>
