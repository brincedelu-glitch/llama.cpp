import { mayBeHeavy, roughTokens, textFiles } from '#lib/utils/heavy-message.ts';
import { describe, expect, it } from 'vitest';

const file = (type: string, size: number, more = {}) =>
	({ file: new File(['x'], 'f'), id: 'a', name: 'f', size, type, ...more }) as never;

describe('heavy message', () => {
	it('counts only what goes into the message as text', () => {
		const files = [
			file('text/plain', 60_000),
			file('image/png', 9_000_000),
			file('text/plain', 60_000, { workshop: true })
		];

		expect(textFiles(files)).toHaveLength(1);
		expect(mayBeHeavy('', files)).toBe(true);
		expect(mayBeHeavy('bonjour', [file('image/png', 9_000_000)])).toBe(false);
	});

	it('knows a log weighs more than prose of the same length', () => {
		const log = '2026-12-27 17:33:30 - [KOTLIN-HB] Screen: ON, Net: WIFI\n'.repeat(100);
		const prose = 'une phrase toute simple qui se lit bien '.repeat(140);

		expect(roughTokens(log) / log.length).toBeGreaterThan(1.3 * (roughTokens(prose) / prose.length));
	});
});
