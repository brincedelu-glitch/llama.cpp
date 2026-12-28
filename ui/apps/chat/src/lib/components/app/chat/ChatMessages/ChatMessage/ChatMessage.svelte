<script lang="ts">
	import {
		ChatMessageAssistant,
		ChatMessageCompaction,
		ChatMessageSynthetic,
		ChatMessageSystem,
		ChatMessageUser
	} from '#lib/components/app/chat/index.ts';
	import {
		AGENTIC_TEXT_COPY_SEPARATOR,
		HUGGING_FACE_ENABLED,
		ROUTES,
		SYSTEM_MESSAGE_PLACEHOLDER
	} from '#lib/constants/index.ts';
	import { setChatMessageActionsContext, setChatMessageEditContext } from '#lib/contexts/index.ts';
	import { AgenticSectionType, MessageRole, MessageType } from '#lib/enums/index.ts';
	import { extensions, findMessageRenderer } from '#lib/extensions/index.ts';
	import { DatabaseService } from '#lib/services/database.service.ts';
	import { chatStore, conversationsStore, deviceStore, uiStore } from '#lib/stores/index.ts';
	import type { ChatMessageActions, ChatMessageDeletionInfo } from '#lib/types/index.ts';
	import { parseFilesToMessageExtras } from '#lib/utils/browser-only.ts';
	import { deriveAgenticSections } from '#lib/utils/index.ts';
	import { goto } from '#lib/utils/navigation.ts';
	import { readEditedReply, writeEditedReply } from '#lib/utils/reply-edit.ts';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';

	interface Props {
		class?: string;
		chatActions: ChatMessageActions;
		message: DatabaseMessage;
		toolMessages?: DatabaseMessage[];
		isLastAssistantMessage?: boolean;
		isLastUserMessage?: boolean;
		nextAssistantMessage?: DatabaseMessage | null;
		siblingInfo?: ChatMessageSiblingInfo | null;
	}

	let {
		chatActions,
		class: className = '',
		isLastAssistantMessage = false,
		isLastUserMessage = false,
		message,
		nextAssistantMessage = null,
		siblingInfo = null,
		toolMessages = []
	}: Props = $props();

	let deletionInfo = $state<ChatMessageDeletionInfo | null>(null);
	// set when an edit starts, and the user's from then on: the message can be read again while it
	// is edited, after a reply on another device for one, and must not take the text back
	let editedContent = $state('');

	// Synthetic cwd-change messages render with the folder-row UI instead
	// of a user bubble. The persisted flag is the single source of truth.
	let isSynthetic = $derived(Boolean(message.isSynthetic));
	let isCompaction = $derived(message.type === MessageType.COMPACTION);

	// a turn that called tools shows as one reply, and what is edited is its answer: its last part
	let editedReply = $derived(
		toolMessages.findLast((m) => m.role === MessageRole.ASSISTANT) ?? message
	);
	let rawEditContent = $derived(
		message.role === MessageRole.ASSISTANT ? writeEditedReply(editedReply) : undefined
	);
	let editedExtras = $state<DatabaseMessageExtra[]>([]);
	let editedUploadedFiles = $state<ChatUploadedFile[]>([]);
	let isEditing = $state(false);
	let showDeleteDialog = $state(false);
	let showForkDialog = $state(false);
	let shouldBranchAfterEdit = $state(false);
	let textareaElement: HTMLTextAreaElement | undefined = $state();

	let showSaveOnlyOption = $derived(message.role === MessageRole.USER);
	let showBranchAfterEditOption = $derived(message.role === MessageRole.ASSISTANT);

	setChatMessageEditContext({
		cancel: handleCancelEdit,
		get editedContent() {
			return editedContent;
		},
		get editedExtras() {
			return editedExtras;
		},
		get editedUploadedFiles() {
			return editedUploadedFiles;
		},
		get isEditing() {
			return isEditing;
		},
		get messageRole() {
			return message.role;
		},
		get originalContent() {
			return message.role === MessageRole.ASSISTANT
				? (rawEditContent ?? message.content)
				: message.content;
		},
		get originalExtras() {
			return message.extra || [];
		},
				get rawEditContent() {
			return rawEditContent;
		},
		resend: message.role === MessageRole.USER ? handleResend : undefined,
		save: handleSaveEdit,
		saveOnly: handleSaveEditOnly,
		setContent: (content: string) => {
			editedContent = content;
		},
		setExtras: (extras: DatabaseMessageExtra[]) => {
			editedExtras = extras;
		},
		setShouldBranchAfterEdit: (value: boolean) => {
			shouldBranchAfterEdit = value;
		},
		setUploadedFiles: (files: ChatUploadedFile[]) => {
			editedUploadedFiles = files;
		},
		get shouldBranchAfterEdit() {
			return shouldBranchAfterEdit;
		},
		get showBranchAfterEditOption() {
			return showBranchAfterEditOption;
		},
		get showSaveOnlyOption() {
			return showSaveOnlyOption;
		},
		startEdit: handleEdit
	});

	setChatMessageActionsContext({
		confirmDelete: handleConfirmDelete,
		copy: handleCopy,
		get deletionInfo() {
			return deletionInfo;
		},
		get forkConversation() {
			const isForkableRole =
				message.role === MessageRole.USER || message.role === MessageRole.ASSISTANT;

			return isForkableRole && messageRenderer?.forkable !== false
				? handleForkConversation
				: undefined;
		},
		navigateToSibling: handleNavigateToSibling,
		requestDelete: handleDelete,
		setShowDeleteDialog: handleShowDeleteDialogChange,
		setShowForkDialog: (show: boolean) => {
			showForkDialog = show;
		},
		share: undefined,
		get showDeleteDialog() {
			return showDeleteDialog;
		},
		get showForkDialog() {
			return showForkDialog;
		},
		get siblingInfo() {
			return siblingInfo;
		}
	});

	// an extension can claim a message and draw it in place of the default
	let messageRenderer = $derived(
		findMessageRenderer(extensions.contributions('messageRenderers'), message)
	);

	$effect(() => {
		const pendingId = chatStore.pendingEditMessageId;

		if (pendingId && pendingId === message.id && !isEditing) {
			handleEdit();
			chatStore.clearPendingEditMessageId();
		}
	});

	async function handleCancelEdit() {
		isEditing = false;

		// If canceling a new system message with placeholder content, remove it without deleting children
		if (message.role === MessageRole.SYSTEM && message.content === SYSTEM_MESSAGE_PLACEHOLDER) {
			const conversationDeleted = await chatStore.removeSystemPromptPlaceholder(message.id);

			if (conversationDeleted) {
				goto(resolve(ROUTES.START));
			}

			return;
		}

		editedContent =
			message.role === MessageRole.ASSISTANT
				? (rawEditContent ?? message.content)
				: message.content;
		editedExtras = message.extra ? [...message.extra] : [];
		editedUploadedFiles = [];
	}

	function handleCopy() {
		// Agentic sessions render as a single entry anchored on the first assistant
		// turn, whose own content is typically just the first tool call. Copy the
		// text sections of the whole session so the clipboard matches the visible
		// response instead of the anchor turn.
		if (message.role === MessageRole.ASSISTANT) {
			const sections = deriveAgenticSections(message, toolMessages, [], false);
			const text = sections
				.filter((section) => section.type === AgenticSectionType.TEXT)
				.map((section) => section.content)
				.join(AGENTIC_TEXT_COPY_SEPARATOR);

			if (text) {
				chatActions.copy(message, text);

				return;
			}
		}

		chatActions.copy(message);
	}

	async function handleConfirmDelete() {
		if (message.role === MessageRole.SYSTEM) {
			const conversationDeleted = await chatStore.removeSystemPromptPlaceholder(message.id);

			if (conversationDeleted) {
				goto(resolve(ROUTES.START));
			}
		} else {
			chatActions.delete(message);
		}

		showDeleteDialog = false;
	}

	async function handleDelete() {
		deletionInfo = await chatStore.getDeletionInfo(message.id);
		showDeleteDialog = true;
	}

	function handleEdit() {
		isEditing = true;

		// Clear temporary placeholder content for system messages
		if (message.role === MessageRole.SYSTEM && message.content === SYSTEM_MESSAGE_PLACEHOLDER) {
			editedContent = '';
		} else if (message.role === MessageRole.ASSISTANT) {
			editedContent = (rawEditContent ?? message.content);
		} else {
			editedContent = message.content;
		}

		// Swapping the static content for a (usually taller) textarea grows the page.
		// use-stick-to-bottom.svelte.ts reads page growth within a short grace window
		// after a press as the reader's own doing; past that window it reads it as new
		// content and jumps straight to the bottom. The press that opened the "more
		// actions" menu can be stale by the time this runs (the menu's own close
		// animation), so a fresh one is dispatched here, right as the growth happens.
		document.documentElement.dispatchEvent(new PointerEvent('pointerdown'));

		textareaElement?.focus({ preventScroll: true });
		editedExtras = message.extra ? [...message.extra] : [];
		editedUploadedFiles = [];

		setTimeout(() => {
			if (textareaElement) {
				textareaElement.focus({ preventScroll: true });
				textareaElement.setSelectionRange(
					textareaElement.value.length,
					textareaElement.value.length
				);
				// Give the textarea room above the virtual keyboard instead of leaving its
				// final position to chance: centering it keeps both the message and the
				// keyboard's eventual footprint in view together.
				textareaElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
			}
		}, 0);
	}

		function handleRegenerate(modelOverride?: string) {
		chatActions.regenerateWithBranching(message, modelOverride);
	}

	    function handleResend() {
		chatActions.editWithBranching(message, message.content.trim(), message.extra || []);
	}

	function handleRegenerateCompaction() {
		chatActions.regenerateCompaction(message);
	}

	function handleContinue() {
		// a turn that called tools goes on from its answer, not from its first step
		chatActions.continueAssistantMessage(editedReply);
	}

	function handleForkConversation(options: { name: string; includeAttachments: boolean }) {
		chatActions.forkConversation(message, options);
	}

	// an agentic turn renders as one message, so a share from it ends at its last step
	function handleShare() {
		uiStore.openConversationShare({
			conversationId: message.convId,
			messageId: toolMessages.at(-1)?.id ?? message.id
		});
	}

	function handleNavigateToSibling(siblingId: string) {
		chatActions.navigateToSibling(siblingId);
	}

	// After the system message flow ends, hand focus to the main chat form
	function focusMainChatForm() {
		if (deviceStore.isMobile) return;

		document.querySelector<HTMLElement>('.chat-screen-form-wrapper .cm-content')?.focus();
	}

	async function handleSaveEdit() {
		if (message.role === MessageRole.SYSTEM) {
			// System messages: update in place without branching
			const newContent = editedContent.trim();

			// If content is empty, remove without deleting children
			if (!newContent) {
				const conversationDeleted = await chatStore.removeSystemPromptPlaceholder(message.id);

				isEditing = false;

				if (conversationDeleted) {
					goto(resolve(ROUTES.START));
				} else {
					focusMainChatForm();
				}

				return;
			}

			await DatabaseService.updateMessage(message.id, { content: newContent });
			const index = conversationsStore.findMessageIndex(message.id);

			if (index !== -1) {
				conversationsStore.updateMessageAtIndex(index, { content: newContent });
			}

			focusMainChatForm();
		} else if (message.role === MessageRole.USER) {
			const finalExtras = await getMergedExtras();

			chatActions.editWithBranching(message, editedContent.trim(), finalExtras);
		} else {
			// For assistant messages, preserve exact content including trailing whitespace
			// This is important for the Continue feature to work properly
			const isSaved = await chatActions.editWithReplacement(
				editedReply,
				readEditedReply(editedContent),
				shouldBranchAfterEdit
			);

			// the form stays open, with the text
			if (!isSaved) {
				toast.error("La modification n'a pas pu être enregistrée. Ton texte est toujours là.");

				return;
			}
		}

		isEditing = false;
		shouldBranchAfterEdit = false;
		editedUploadedFiles = [];
	}

	async function handleSaveEditOnly() {
		if (message.role === MessageRole.USER) {
			// For user messages, trim to avoid accidental whitespace
			const finalExtras = await getMergedExtras();

			chatActions.editUserMessagePreserveResponses(message, editedContent.trim(), finalExtras);
		}

		isEditing = false;
		editedUploadedFiles = [];
	}

	async function getMergedExtras(): Promise<DatabaseMessageExtra[]> {
		if (editedUploadedFiles.length === 0) {
			return editedExtras;
		}

		const plainFiles = $state.snapshot(editedUploadedFiles);
		const result = await parseFilesToMessageExtras(plainFiles);
		const newExtras = result?.extras || [];

		return [...editedExtras, ...newExtras];
	}

	function handleShowDeleteDialogChange(show: boolean) {
		showDeleteDialog = show;
	}
</script>

<div>
	{#if message.role === MessageRole.SYSTEM}
		<ChatMessageSystem bind:textareaElement class={className} {message} />
	{:else if messageRenderer}
		<messageRenderer.component class={className} {message} />
	{:else if isCompaction}
		<ChatMessageCompaction class={className} {message} onRegenerate={handleRegenerateCompaction} />
	{:else if isSynthetic}
		<ChatMessageSynthetic class={className} {message} />
	{:else if message.role === MessageRole.USER}
		<ChatMessageUser class={className} {isLastUserMessage} {message} {nextAssistantMessage} />
	{:else}
		<ChatMessageAssistant
			bind:textareaElement
			class={className}
			{isLastAssistantMessage}
			{message}
			onContinue={handleContinue}
			onRegenerate={handleRegenerate}
			{toolMessages}
		/>
	{/if}
</div>
