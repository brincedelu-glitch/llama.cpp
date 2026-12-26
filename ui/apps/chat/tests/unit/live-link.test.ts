import { keepLiveLink } from '#lib/utils/live-link.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const listeners = new Map<string, () => void>();
const target = {
	addEventListener: (name: string, listener: () => void) => listeners.set(name, listener),
	hidden: false,
	removeEventListener: (name: string) => listeners.delete(name)
};

/** A stream that says one thing, then nothing, and fails once let go. */
function silent(signal: AbortSignal): Response {
	return new Response(
		new ReadableStream({
			start(controller) {
				controller.enqueue(new TextEncoder().encode('x'));
				signal.addEventListener('abort', () => controller.error(new Error('aborted')));
			}
		})
	);
}

describe('keepLiveLink', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('document', target);
		vi.stubGlobal('window', target);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('opens a stream again when it goes silent, or the page comes back', async () => {
		const stop = new AbortController();
		const open = vi.fn(async (signal: AbortSignal) => silent(signal));
		const link = keepLiveLink({
			open,
			read: async (response) => void (await response.text()),
			retryMaxMs: 1000,
			retryMs: 100,
			signal: stop.signal,
			silenceMs: 5000
		});

		await vi.advanceTimersByTimeAsync(4000);
		expect(open).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(2000);
		expect(open).toHaveBeenCalledTimes(2);

		listeners.get('visibilitychange')?.();
		await vi.advanceTimersByTimeAsync(10);
		expect(open).toHaveBeenCalledTimes(3);

		stop.abort();
		await vi.advanceTimersByTimeAsync(10);
		await link;
	});

	it('stops at an error that a retry cannot change', async () => {
		const open = vi.fn(async () => {
			throw new Error('404');
		});

		await keepLiveLink({
			open,
			read: async () => {},
			retryMaxMs: 1000,
			retryMs: 100,
			shouldRetry: () => false,
			signal: new AbortController().signal,
			silenceMs: 5000
		});
		expect(open).toHaveBeenCalledTimes(1);
	});
});
