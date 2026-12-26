import { StreamBatcher } from '#lib/utils/stream-batcher.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setup = () => {
	const seen: string[] = [];
	const batcher = new StreamBatcher<number>(200, {
		text: (kind, text) => seen.push(`${kind}:${text}`),
		timings: (n) => seen.push(`timings:${n}`),
		tools: () => seen.push('tools')
	});

	return { batcher, seen };
};

describe('StreamBatcher', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('hands the first pieces over at once, then a few times per second', () => {
		const { batcher, seen } = setup();

		for (let i = 0; i < 100; i++) {
			batcher.add('content', 'x');
			vi.advanceTimersByTime(20);
		}

		vi.advanceTimersByTime(200);

		expect(seen[0]).toBe('content:x');
		expect(seen.length).toBeLessThanOrEqual(12);
		expect(seen.map((s) => s.slice('content:'.length)).join('')).toBe('x'.repeat(100));
	});

	it('keeps the order between reasoning, text and tool calls', () => {
		const { batcher, seen } = setup();

		batcher.add('reasoning', 'a');
		batcher.add('reasoning', 'b');
		batcher.add('content', 'c');
		batcher.add('tools');
		batcher.add('tools');
		batcher.add('content', 'd');
		batcher.flush();

		expect(seen).toEqual(['reasoning:ab', 'content:c', 'tools', 'content:d']);
	});

	it('keeps the last timings only, before the text', () => {
		const { batcher, seen } = setup();

		batcher.addTimings(1);
		batcher.add('content', 'a');
		batcher.addTimings(2);
		batcher.flush();
		batcher.flush();

		expect(seen).toEqual(['timings:2', 'content:a']);
	});

	it('forgets what waits once cleared', () => {
		const { batcher, seen } = setup();

		batcher.add('content', 'a');
		batcher.clear();
		vi.advanceTimersByTime(1000);

		expect(seen).toEqual([]);
	});
});
