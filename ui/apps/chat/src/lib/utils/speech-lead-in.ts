/**
 * A lead-in before a voice starts. A car or a Bluetooth speaker sleeps between two sounds and
 * swallows the first second or so while it wakes: waiting would not wake it, only sound does. So
 * it gets a hiss too faint to hear, since some of them take pure digital silence for no sound.
 */

const WAV_PCM = 1;
const WAV_FLOAT = 3;
const WAV_EXTENSIBLE = 0xfffe;
/** About -84 dB: a couple of steps of a 16-bit sample. */
const HISS = 2 / 32768;

/** What a phone gets when the setting is left empty. A computer's speakers are awake. */
export const TOUCH_LEAD_IN_SECONDS = 1.5;
export const MAX_LEAD_IN_SECONDS = 5;

/** The lead-in asked for, in seconds; an empty setting picks one for the device. */
export function leadInSeconds(setting: unknown, isTouch: boolean): number {
	const text = String(setting ?? '')
		.trim()
		.replace(',', '.');
	const seconds = text ? Number(text) : NaN;

	if (!Number.isFinite(seconds)) return isTouch ? TOUCH_LEAD_IN_SECONDS : 0;

	return Math.min(Math.max(seconds, 0), MAX_LEAD_IN_SECONDS);
}

function writeText(view: DataView, at: number, text: string) {
	for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i));
}

function readText(view: DataView, at: number): string {
	return String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
}

function hiss(frames: number, channels: number, format: number, bits: number): Uint8Array | null {
	const isFloat = format === WAV_FLOAT && bits === 32;

	if (!isFloat && !(format === WAV_PCM && bits === 16)) return null;

	const samples = frames * channels;
	const view = new DataView(new ArrayBuffer((samples * bits) / 8));

	for (let i = 0; i < samples; i++) {
		const value = (Math.random() * 2 - 1) * HISS;

		if (isFloat) view.setFloat32(i * 4, value, true);
		else view.setInt16(i * 2, Math.round(value * 32768), true);
	}

	return new Uint8Array(view.buffer);
}

/** A clip of nothing but the lead-in, to play while the voice is being made. */
export function leadInClip(seconds: number, rate = 44100): Blob {
	const body = hiss(Math.round(seconds * rate), 1, WAV_PCM, 16)!;
	const head = new DataView(new ArrayBuffer(44));

	writeText(head, 0, 'RIFF');
	head.setUint32(4, 36 + body.length, true);
	writeText(head, 8, 'WAVEfmt ');
	head.setUint32(16, 16, true);
	head.setUint16(20, WAV_PCM, true);
	head.setUint16(22, 1, true);
	head.setUint32(24, rate, true);
	head.setUint32(28, rate * 2, true);
	head.setUint16(32, 2, true);
	head.setUint16(34, 16, true);
	writeText(head, 36, 'data');
	head.setUint32(40, body.length, true);

	return new Blob([head.buffer, body.buffer as ArrayBuffer], { type: 'audio/wav' });
}

/** The same WAV with the lead-in in front. One it cannot read comes back as it was. */
export async function withLeadIn(clip: Blob, seconds: number): Promise<Blob> {
	if (seconds <= 0) return clip;

	const buffer = await clip.arrayBuffer();
	const view = new DataView(buffer);

	if (buffer.byteLength < 44 || readText(view, 0) !== 'RIFF' || readText(view, 8) !== 'WAVE') {
		return clip;
	}

	let format = 0;
	let channels = 0;
	let rate = 0;
	let bits = 0;

	for (let at = 12; at + 8 <= buffer.byteLength; ) {
		const name = readText(view, at);
		const size = view.getUint32(at + 4, true);
		const start = at + 8;

		if (name === 'fmt ' && start + 16 <= buffer.byteLength) {
			format = view.getUint16(start, true);
			channels = view.getUint16(start + 2, true);
			rate = view.getUint32(start + 4, true);
			bits = view.getUint16(start + 14, true);

			if (format === WAV_EXTENSIBLE && size >= 26) format = view.getUint16(start + 24, true);
		} else if (name === 'data') {
			const lead = hiss(Math.round(seconds * rate), channels, format, bits);

			if (!lead?.length) return clip;

			// a streamed WAV may give no real size: what is there counts
			const voice = buffer.slice(start, Math.min(start + size, buffer.byteLength));
			const head = new DataView(buffer.slice(0, start));

			head.setUint32(4, start - 8 + lead.length + voice.byteLength, true);
			head.setUint32(at + 4, lead.length + voice.byteLength, true);

			return new Blob([head.buffer, lead.buffer as ArrayBuffer, voice], { type: 'audio/wav' });
		}

		at = start + size + (size % 2);
	}

	return clip;
}
