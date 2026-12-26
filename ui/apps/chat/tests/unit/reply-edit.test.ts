import { readEditedReply, writeEditedReply } from '#lib/utils/reply-edit.ts';
import { describe, expect, it } from 'vitest';

describe('reply edit', () => {
	it('gives back what it was given', () => {
		for (const reply of [
			{ content: 'Bonjour ', reasoningContent: 'je pense\n\nencore' },
			{ content: 'Bonjour\n\n```js\n1\n```' }
		])
			expect(readEditedReply(writeEditedReply(reply))).toEqual(reply);
	});

	it('mends a reply whose reasoning was saved in its text', () => {
		const text = writeEditedReply({
			content: '<think>\nje pense\n</think>\n\n\nBonjour',
			reasoningContent: 'je pense'
		});

		expect(readEditedReply(text)).toEqual({ content: 'Bonjour', reasoningContent: 'je pense' });
	});

	it('takes a text without its tags for the answer', () => {
		expect(readEditedReply('Bonjour')).toEqual({ content: 'Bonjour' });
		expect(readEditedReply('<think>\nsans fin')).toEqual({ content: '<think>\nsans fin' });
	});
});
