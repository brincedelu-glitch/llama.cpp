import { followRoom, isVoice, loudness } from '#lib/utils/voice-meter.ts';
import { describe, expect, it } from 'vitest';

describe('voice meter', () => {
	/** Ticks that count as a voice, over a run of loudnesses. */
	const voiced = (levels: number[]) => {
		let room = 0;

		return levels.filter((level) => isVoice(level, (room = followRoom(room, level)))).length;
	};

	it('hears a voice over a quiet room, pauses included', () => {
		expect(voiced([0.002, 0.002, 0.05, 0.08, 0.003, 0.06])).toBe(3);
	});

	it('takes a steady hum for the room', () => {
		expect(voiced(Array(400).fill(0.02))).toBeLessThan(80);
		expect(voiced(Array(100).fill(0.004))).toBe(0);
	});

	it('measures loudness', () => {
		expect(loudness([0.5, -0.5])).toBeCloseTo(0.5);
		expect(loudness([])).toBe(0);
	});
});
