import { MessageRole } from '#lib/enums/index.ts';
import type { DatabaseMessage } from '#lib/types/index.ts';
import { contextMarkAfter, formatContextMark } from '#lib/utils/context-mark.ts';
import { describe, expect, it } from 'vitest';

const reply = (timings?: object) =>
	({ content: 'x', role: MessageRole.ASSISTANT, timings }) as unknown as DatabaseMessage;

describe('context mark', () => {
	it('counts the last reply that reported its tokens', () => {
		const messages = [reply({ predicted_n: 5 }), reply({ cache_n: 45000, predicted_n: 200, prompt_n: 30 }), reply()];

		expect(contextMarkAfter(messages, 204800)).toEqual({ total: 204800, used: 45230 });
	});

	it('is absent on a first message or an unknown context size', () => {
		expect(contextMarkAfter([], 204800)).toBeUndefined();
		expect(contextMarkAfter([reply({ prompt_n: 10 })], null)).toBeUndefined();
	});

	it('reads as one short French phrase', () => {
		expect(formatContextMark({ total: 204800, used: 45230 })).toBe(
			'contexte : 45 230 / 204 800 jetons, 78 % libres'
		);
	});
});
