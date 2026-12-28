/**
 * placeStore - Where the model's tools work: its own Linux ("bulle"), the PC, or nowhere
 *
 * The harness holds the switch and enforces it; only the user turns it, from the workshop. A tool
 * call says which place it was allowed for, so a switch turned meanwhile never sends to the PC a
 * call nobody approved there. Served by llama-server itself, the page has no switch.
 */

import { HarnessService, type Place, type PlaceState } from '#lib/services/harness.service.ts';
import { ApiError } from '#lib/utils/api-fetch.ts';

const POLL_MS = 15_000;
const ANSWER_MS = 10_000;
const RETRY_MS = 3000;
/** With the page in front, the user sees that the network is gone and can act. */
const TRIES_IN_FRONT = 5;

class PlaceStore {
	/** Null until the harness answers, and where there is none. */
	state = $state.raw<PlaceState | null>(null);

	private hasSwitch = true;
	private turns = 0;

	get isPcOpen(): boolean {
		return this.state?.mode === 'pc';
	}

	/** The place right now, asked of the harness; undefined where there is none, or no answer. */
	async read(): Promise<Place | undefined> {
		if (!this.hasSwitch) return undefined;

		const turn = this.turns;

		try {
			const state = await HarnessService.place(AbortSignal.timeout(ANSWER_MS));

			// an answer from before the user turned the switch is old news
			if (turn === this.turns) this.state = state;

			return state.mode;
		} catch (error) {
			if (error instanceof ApiError && error.status === 404) this.hasSwitch = false;

			return undefined;
		}
	}

	/**
	 * The same for a tool call, which waits for the network to come back: without an answer it
	 * would ask for a permission that nobody is there to give, on a phone that changed network.
	 */
	async readForCall(signal?: AbortSignal): Promise<Place | undefined> {
		let tries = 0;

		for (;;) {
			const place = await this.read();

			// a harness that never answered may not be there at all
			if (place || !this.hasSwitch || !this.state || signal?.aborted) return place;

			if (!document.hidden && ++tries >= TRIES_IN_FRONT) return undefined;

			await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
		}
	}

	async turn(mode: Place, minutes: number | null = null): Promise<void> {
		this.turns++;
		this.state = await HarnessService.setPlace(mode, minutes);
		this.turns++;
	}

	/** Keeps the state fresh while the workshop's key shows; give the return value to an `$effect`. */
	watch(): () => void {
		void this.read();

		const timer = setInterval(() => !document.hidden && void this.read(), POLL_MS);

		return () => clearInterval(timer);
	}
}

export const placeStore = new PlaceStore();
