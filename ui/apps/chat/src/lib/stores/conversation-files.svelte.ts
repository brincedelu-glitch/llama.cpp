/**
 * The files of the open conversation, whoever brought them: the messages of the user,
 * the tools. One dialog shows them, opened under the chat form or from its + menu.
 */

import { conversationsStore } from './conversations/index.svelte';
import type { DatabaseMessage, DatabaseMessageExtra } from '#lib/types/index.ts';

export interface MessageFiles {
	files: DatabaseMessageExtra[];
	message: DatabaseMessage;
}

class ConversationFilesStore {
	groups: MessageFiles[] = $derived(
		(conversationsStore.activeMessages as DatabaseMessage[])
			.filter((message) => (message.extra?.length ?? 0) > 0)
			.map((message) => ({ files: message.extra!, message }))
	);
	count = $derived(this.groups.reduce((total, { files }) => total + files.length, 0));
	open = $state(false);
}

export const conversationFilesStore = new ConversationFilesStore();
