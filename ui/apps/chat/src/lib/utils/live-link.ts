import { sleep } from './sleep';

/**
 * Keeps an event stream alive. A phone that changes network, or puts the page aside for a while,
 * can leave a stream open that never brings anything again: nothing fails, the page just waits.
 * So a stream that stays silent for too long is opened again, and so is any stream when the page
 * comes back to the front or the network returns.
 */
export interface LiveLinkOptions {
	/** Opens the stream. Its signal ends with this link, or when the stream went silent. */
	open: (signal: AbortSignal) => Promise<Response>;
	/** Reads one opened stream to its end. */
	read: (response: Response, signal: AbortSignal) => Promise<void>;
	/** Longer than the pause between two signs of life of the server. */
	silenceMs: number;
	retryMs: number;
	retryMaxMs: number;
	signal: AbortSignal;
	/** False for an error that a retry can't change. */
	shouldRetry?: (error: unknown) => boolean;
}

/** Calls back when the page comes to the front, or the network returns. */
export function onPageBack(callback: () => void): () => void {
	const visible = () => {
		if (!document.hidden) callback();
	};

	document.addEventListener('visibilitychange', visible);
	window.addEventListener('pageshow', visible);
	window.addEventListener('online', callback);

	return () => {
		document.removeEventListener('visibilitychange', visible);
		window.removeEventListener('pageshow', visible);
		window.removeEventListener('online', callback);
	};
}

/** The same response, telling of every piece that arrives. */
function heard(response: Response, onBytes: () => void): Response {
	if (!response.body) return response;

	const tap = new TransformStream<Uint8Array, Uint8Array>({
		transform(chunk, controller) {
			onBytes();
			controller.enqueue(chunk);
		}
	});

	return new Response(response.body.pipeThrough(tap), {
		headers: response.headers,
		status: response.status
	});
}

export async function keepLiveLink(options: LiveLinkOptions): Promise<void> {
	const { open, read, retryMaxMs, retryMs, shouldRetry, signal, silenceMs } = options;

	let delay = retryMs;
	let current: AbortController | null = null;
	let wakeUp: (() => void) | null = null;

	const offPageBack = onPageBack(() => {
		delay = retryMs;
		current?.abort();
		wakeUp?.();
	});
	const stop = () => {
		current?.abort();
		wakeUp?.();
	};

	signal.addEventListener('abort', stop);

	try {
		while (!signal.aborted) {
			const controller = new AbortController();

			current = controller;

			let timer = setTimeout(() => controller.abort(), silenceMs);

			const alive = () => {
				clearTimeout(timer);
				timer = setTimeout(() => controller.abort(), silenceMs);
				delay = retryMs;
			};

			try {
				const response = await open(controller.signal);

				await read(heard(response, alive), controller.signal);
			} catch (error) {
				if (!controller.signal.aborted && shouldRetry?.(error) === false) return;
			} finally {
				clearTimeout(timer);
				current = null;
			}

			if (signal.aborted) return;

			// put aside on purpose: open it again at once
			if (controller.signal.aborted) continue;

			await Promise.race([sleep(delay), new Promise<void>((resolve) => (wakeUp = resolve))]);
			wakeUp = null;
			delay = Math.min(delay * 2, retryMaxMs);
		}
	} finally {
		offPageBack();
		signal.removeEventListener('abort', stop);
	}
}
