/**
 * todayStore - The day it is, for the times that read `01:49` today and `hier 01:49` tomorrow:
 * a chat left open past midnight must not show last night's messages as today's.
 */

import { browser } from '$app/env';

const CHECK_MS = 30_000;

class TodayStore {
	/** Changes at midnight only; pass it as the `now` of formatMessageTime. */
	start = $state(startOfDay());

	constructor() {
		if (!browser) return;

		const check = () => {
			const start = startOfDay();

			if (start !== this.start) this.start = start;
		};

		setInterval(check, CHECK_MS);
		// a hidden page's timers sleep: the day may have changed meanwhile
		document.addEventListener('visibilitychange', check);
	}
}

function startOfDay(): number {
	const now = new Date(Date.now());

	return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

export const todayStore = new TodayStore();
