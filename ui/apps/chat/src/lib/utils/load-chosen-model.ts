import { modelsStore, voiceStore } from '#lib/stores/index.ts';
import type { ModelOption } from '#lib/types/models.js';

/**
 * Loads a model from its button, and picks it: whoever loads a model means to talk to it, and the
 * next message would otherwise bring the one picked before back in its place.
 */
export async function loadChosenModel(option: ModelOption): Promise<void> {
	// a model that only listens is no one to talk to
	if (voiceStore.roleOf(option.model) === null)
		await modelsStore.selectModelById(option.id, { recordRecent: true });

	await modelsStore.status.load(option.model);
}
