import { agenticStore } from '#lib/stores/agentic/index.svelte.ts';
import { chatStore } from '#lib/stores/chat/index.svelte.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { deviceStore } from '#lib/stores/device.svelte.ts';
import { gardienStore } from '#lib/stores/gardien.svelte.ts';
import { toast } from 'svelte-sonner';

const TEXT = {
	action: 'Y aller',
	busy: 'Elle travaille dans cette page',
	busyMore: 'Aller chez le gardien ferme la page, et arrête ce qu’elle fait.'
};

/** Goes to the keeper's page, without stopping by surprise a model at work in this one. */
export function openGardien(): void {
	const id = conversationsStore.activeConversation?.id ?? '';
	const url = `${gardienStore.url}?rester=1`;
	const go = () => location.assign(url);

	if (!id || !(chatStore.isChatLoadingInternal(id) || agenticStore.isRunning(id))) return go();

	// a computer has room for both pages
	if (!deviceStore.isMobile && window.open(url, '_blank')) return;

	toast.warning(TEXT.busy, {
		action: { label: TEXT.action, onClick: go },
		description: TEXT.busyMore
	});
}
