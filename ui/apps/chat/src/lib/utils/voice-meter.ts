/**
 * Whether someone is speaking, from the loudness of the microphone alone. Nothing is recorded, and
 * nothing leaves the page.
 */

const TICK_MS = 100;
/** Loudness under which nothing counts as a voice, and how far above the room's own it must be. */
const MIN_LOUDNESS = 0.01;
const ABOVE_ROOM = 3;
/** How fast the loudness of the room follows a room that gets louder. */
const ROOM_RISE = 1.02;

export interface VoiceMeter {
	close(): void;
	unwatch(): void;
	/** Calls back once, when there has been this much voice from now on. */
	watch(voiceMs: number, onVoice: () => void): void;
}

export function loudness(samples: ArrayLike<number>): number {
	let sum = 0;

	for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];

	return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

/** The room's own loudness, the lowest heard lately. */
export function followRoom(room: number, now: number): number {
	return Math.min(now, Math.max(room, MIN_LOUDNESS / ABOVE_ROOM) * ROOM_RISE);
}

export function isVoice(now: number, room: number): boolean {
	return now >= MIN_LOUDNESS && now >= room * ABOVE_ROOM;
}

/** Null where the microphone can't be had: dictation then does without. */
export async function openVoiceMeter(): Promise<VoiceMeter | null> {
	let stream: MediaStream | null = null;

	try {
		stream = await navigator.mediaDevices.getUserMedia({ audio: true });

		const context = new AudioContext();
		const analyser = context.createAnalyser();
		const samples = new Float32Array(analyser.fftSize);

		context.createMediaStreamSource(stream).connect(analyser);

		let room = MIN_LOUDNESS / ABOVE_ROOM;
		let left = 0;
		let callback: (() => void) | null = null;

		const timer = setInterval(() => {
			analyser.getFloatTimeDomainData(samples);

			const now = loudness(samples);

			room = followRoom(room, now);

			if (!callback || !isVoice(now, room)) return;

			left -= TICK_MS;

			if (left > 0) return;

			const done = callback;

			callback = null;
			done();
		}, TICK_MS);
		const tracks = stream.getTracks();

		return {
			close() {
				clearInterval(timer);
				callback = null;
				for (const track of tracks) track.stop();
				void context.close();
			},
			unwatch() {
				callback = null;
			},
			watch(voiceMs, onVoice) {
				left = voiceMs;
				callback = onVoice;
			}
		};
	} catch {
		for (const track of stream?.getTracks() ?? []) track.stop();

		return null;
	}
}
