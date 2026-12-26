/**
 * StreamBatcher - Hands a streamed reply over a few times per second instead of token by token.
 *
 * Every piece that reaches the stores makes the browser draw the message again. On a PC whose
 * graphics card runs the model too, those draws are time the model does not get: about 8 % of the
 * generation speed with one draw per piece. The first piece goes through at once, the
 * next ones at most every `delayMs`.
 */

export type StreamPieceKind = 'content' | 'reasoning' | 'tools';

export class StreamBatcher<T> {
	private isPending = false;
	private kind: StreamPieceKind | undefined;
	private lastAt = -Infinity;
	private text = '';
	private timer: ReturnType<typeof setTimeout> | undefined;
	private timings: T | undefined;

	add(kind: StreamPieceKind, text = ''): void {
		// what the model wrote stays in order
		if (this.kind !== undefined && this.kind !== kind) this.flush();

		this.kind = kind;
		this.text += text;
		this.schedule();
	}

	addTimings(timings: T): void {
		this.timings = timings;
		this.schedule();
	}

	/** Forgets what waits. */
	clear(): void {
		clearTimeout(this.timer);
		this.timer = undefined;
		this.isPending = false;
		this.kind = undefined;
		this.text = '';
		this.timings = undefined;
	}

	constructor(
		private readonly delayMs: number,
		private readonly out: {
			text: (kind: 'content' | 'reasoning', text: string) => void;
			timings: (timings: T) => void;
			/** The tool calls are read at the last moment: they hold all their pieces so far */
			tools: () => void;
		}
	) {}

	flush(): void {
		if (!this.isPending) return;

		const { kind, text, timings } = this;

		this.clear();
		this.lastAt = performance.now();

		if (timings !== undefined) this.out.timings(timings);

		if (kind === 'tools') this.out.tools();
		else if (kind !== undefined) this.out.text(kind, text);
	}

	private schedule(): void {
		this.isPending = true;

		if (this.timer !== undefined) return;

		// once the pieces that came together are all read
		this.timer = setTimeout(
			() => this.flush(),
			Math.max(0, this.delayMs - (performance.now() - this.lastAt))
		);
	}
}
