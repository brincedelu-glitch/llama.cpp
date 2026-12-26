import { describe, expect, it } from 'vitest';
import { AttachmentType, ContentPartType, MessageRole } from '#lib/enums/index.ts';
import { ChatService } from '#lib/services/chat.service.ts';
import type { DatabaseMessage, DatabaseMessageExtra } from '#lib/types/index.ts';

const image = {
	base64Url:
		'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	name: 'chat.png',
	type: AttachmentType.IMAGE
} as DatabaseMessageExtra;

const message = (content: string, extra: DatabaseMessageExtra[]) =>
	({
		children: [],
		content,
		convId: 'c',
		extra,
		id: 'm',
		parent: null,
		role: MessageRole.USER,
		timestamp: 0,
		type: 'text'
	}) as unknown as DatabaseMessage & { extra: DatabaseMessageExtra[] };

const convert = (extra: DatabaseMessageExtra[], visionInput?: boolean, content = 'regarde') =>
	ChatService.convertDbMessageToApiChatMessageData(message(content, extra), { visionInput });

describe('images sent to a model without vision', () => {
	it('leaves a note instead of the image', async () => {
		const sent = JSON.stringify((await convert([image], false)).content);

		expect(sent).toContain('regarde');
		expect(sent).toContain('chat.png');
		expect(sent).not.toContain(ContentPartType.IMAGE_URL);
	});

	it('keeps a message made of an image alone readable', async () => {
		expect(JSON.stringify((await convert([image], false, '')).content)).toContain('chat.png');
	});
});
