/**
 * attentionStore - Calls the user back: a short chime, a blinking tab title and, once allowed, a
 * notification of the system. The title and the notification are for a page out of sight only.
 */

import { APP_NAME, SETTINGS_KEYS } from '#lib/constants/index.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';

const BLINK_MS = 1000;
const NOTIFICATION_TAG = 'llama-chat-attention';

/** Two soft notes, a fourth apart: hertz, and when each starts, in seconds. */
const CHIME = [
	{ at: 0, hertz: 660 },
	{ at: 0.16, hertz: 880 }
];
const NOTE_SECONDS = 0.35;
const VOLUME = 0.15;

class AttentionStore {
	private audio: AudioContext | null = null;
	private blink: ReturnType<typeof setInterval> | undefined;
	private title = '';

	call(text: string): void {
		const config = settingsStore.config;

		if (config[SETTINGS_KEYS.ALERT_SOUND] !== false) void this.chime();

		if (!document.hidden) return;

		this.blinkTitle(text);

		if (config[SETTINGS_KEYS.ALERT_NOTIFICATION] === true) void this.notify(text);
	}

	/** Asks the browser once; false when it said no, or can't on this page (plain HTTP). */
	async allowNotifications(): Promise<boolean> {
		if (typeof Notification === 'undefined') return false;

		return (await Notification.requestPermission()) === 'granted';
	}

	private blinkTitle(text: string): void {
		this.stopBlinking();
		this.title = document.title;

		let on = false;

		const swap = () => (document.title = (on = !on) ? `🔔 ${text}` : this.title);

		swap();
		this.blink = setInterval(swap, BLINK_MS);
		document.addEventListener('visibilitychange', this.stopBlinking, { once: true });
	}

	private stopBlinking = (): void => {
		if (this.blink === undefined) return;

		clearInterval(this.blink);
		this.blink = undefined;
		document.title = this.title;
	};

	private async chime(): Promise<void> {
		try {
			this.audio ??= new AudioContext();

			const audio = this.audio;

			// a page nobody has touched yet may not make a sound
			if (audio.state !== 'running') await audio.resume();

			for (const { at, hertz } of CHIME) {
				const from = audio.currentTime + at;
				const note = audio.createOscillator();
				const gain = audio.createGain();

				note.frequency.value = hertz;
				gain.gain.setValueAtTime(0, from);
				gain.gain.linearRampToValueAtTime(VOLUME, from + 0.02);
				gain.gain.exponentialRampToValueAtTime(0.001, from + NOTE_SECONDS);
				note.connect(gain).connect(audio.destination);
				note.start(from);
				note.stop(from + NOTE_SECONDS);
			}
		} catch {
			// no sound on this device
		}
	}

	private async notify(body: string): Promise<void> {
		if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

		const options = { body, tag: NOTIFICATION_TAG };

		try {
			// Android only shows the ones a service worker sends
			const worker = await navigator.serviceWorker?.getRegistration();

			if (worker) {
				await worker.showNotification(APP_NAME, options);
			} else {
				const note = new Notification(APP_NAME, options);

				note.onclick = () => {
					window.focus();
					note.close();
				};
			}
		} catch {
			// the title still blinks
		}
	}
}

export const attentionStore = new AttentionStore();
