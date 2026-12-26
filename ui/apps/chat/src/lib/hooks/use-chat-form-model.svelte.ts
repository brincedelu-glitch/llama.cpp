/**
 * Model state for the chat form's action bar.
 *
 * Keeps the user's pick on a router, falling back to a loading, then the first
 * loaded, model while there is none, and reactively tracks
 * which modalities (vision / audio / video) the active model supports -
 * fetching model props from the server on demand if they are not cached yet.
 */

import { conversationsStore, modelsStore, serverStore } from '#lib/stores/index.ts';
import type { DatabaseMessage } from '#lib/types/database.js';
import { getConversationModel } from '#lib/utils/index.ts';
import { getChatFormModelState } from '#lib/utils/model-selection.ts';

export function useChatFormModel() {
	const isRouter = $derived(serverStore.isRouterMode);
	const conversationModel = $derived(
		getConversationModel(conversationsStore.activeMessages as DatabaseMessage[])
	);

	let lastSyncedConversationModel: string | null = null;

	// On a router the pick in the form always wins: a conversation answered by another model
	// changes nothing, as going back to that one would unload what the user has just loaded.
	// Only with nothing picked, after a reload, is a model chosen: the one that is up, else the
	// conversation's. This runs in every selector on the page, the replies' badges included.
	$effect(() => {
		if (!isRouter || modelsStore.selectedModelId || modelsStore.routerModels.length === 0) return;

		if (conversationsStore.activeMessages.length === 0) return;

		// a model the selector doesn't list is never picked
		const visible = modelsStore.getVisibleModels();
		const pick =
			visible.find((m) => modelsStore.isModelLoading(m.model)) ??
			visible.find((m) => modelsStore.loadedModelIds.includes(m.model)) ??
			modelsStore.models.find((m) => m.model === conversationModel);

		if (pick) void modelsStore.selectModelById(pick.id);
	});

	$effect(() => {
		if (isRouter || !conversationModel || conversationModel === lastSyncedConversationModel) return;

		if (modelsStore.models.some((m) => m.model === conversationModel)) {
			modelsStore.selectedModelName = conversationModel;
			modelsStore.selectModelByName(conversationModel);
		} else {
			modelsStore.selectedModelName = null;
			modelsStore.clearSelection();
		}

		lastSyncedConversationModel = conversationModel;
	});

	const activeModelId = $derived(modelsStore.activeModelId);

	let modelPropsVersion = $state(0); // Used to trigger reactivity after fetch

	$effect(() => {
		if (activeModelId) {
			const cached = modelsStore.props.getModelProps(activeModelId);

			if (!cached) {
				modelsStore.props.fetchModelProps(activeModelId).then(() => {
					modelPropsVersion++;
				});
			}
		}
	});

	const hasAudioModality = $derived.by(() => {
		void modelPropsVersion;

		return activeModelId ? modelsStore.props.modelSupportsAudio(activeModelId) : false;
	});
	const hasVideoModality = $derived.by(() => {
		void modelPropsVersion;

		return activeModelId ? modelsStore.props.modelSupportsVideo(activeModelId) : false;
	});
	const hasVisionModality = $derived.by(() => {
		void modelPropsVersion;

		return activeModelId ? modelsStore.props.modelSupportsVision(activeModelId) : false;
	});
	// the form's selection decides the state; the conversation's model only counts when nothing is selected
	const modelState = $derived(
		getChatFormModelState({
			conversationModel,
			isRouter,
			models: modelsStore.models,
			selectedModelId: modelsStore.selectedModelId
		})
	);
	const hasModelSelected = $derived(modelState.hasModelSelected);
	const isSelectedModelInCache = $derived(modelState.isSelectedModelAvailable);

	return {
		get conversationModel() {
			return conversationModel;
		},
		get hasAudioModality() {
			return hasAudioModality;
		},
		get hasModelSelected() {
			return hasModelSelected;
		},
		get hasVideoModality() {
			return hasVideoModality;
		},
		get hasVisionModality() {
			return hasVisionModality;
		},
		get isRouter() {
			return isRouter;
		},
		get isSelectedModelInCache() {
			return isSelectedModelInCache;
		}
	};
}
