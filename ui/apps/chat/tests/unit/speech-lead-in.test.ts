import { leadInClip, leadInSeconds, withLeadIn } from '#lib/utils/speech-lead-in.ts';
import { describe, expect, it } from 'vitest';

describe('speech lead-in', () => {
	it('picks a length for the device when the setting is empty', () => {
		expect(leadInSeconds('', true)).toBe(1.5);
		expect(leadInSeconds(undefined, false)).toBe(0);
		expect(leadInSeconds('0', true)).toBe(0);
		expect(leadInSeconds('2,5', false)).toBe(2.5);
		expect(leadInSeconds('99', false)).toBe(5);
		expect(leadInSeconds('abc', true)).toBe(1.5);
	});

	it('puts the lead-in in front and leaves the voice as it was', async () => {
		const voice = leadInClip(0.5, 24000);
		const long = await withLeadIn(voice, 1);
		const before = new Uint8Array(await voice.arrayBuffer());
		const after = new Uint8Array(await long.arrayBuffer());
		const view = new DataView(after.buffer);

		expect(after.length).toBe(before.length + 48000);
		expect(view.getUint32(40, true)).toBe(after.length - 44);
		expect(view.getUint32(4, true)).toBe(after.length - 8);
		expect(after.slice(44 + 48000)).toEqual(before.slice(44));
	});

	it('gives back what it cannot read', async () => {
		const other = new Blob(['not a wav at all, but long enough to look like one maybe']);

		expect(await withLeadIn(other, 1)).toBe(other);
		expect(await withLeadIn(leadInClip(0.1), 0)).toBeInstanceOf(Blob);
	});
});
