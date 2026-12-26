import { followSpeech, joinSpeech, speechLanguage, speechText } from '#lib/utils/browser-speech.ts';
import { describe, expect, it } from 'vitest';

describe('browser speech', () => {
	it('takes the language set, with its region, or the browser one', () => {
		expect(speechLanguage('ja', 'fr-FR')).toBe('ja-JP');
		expect(speechLanguage('', 'fr')).toBe('fr-FR');
		expect(speechLanguage(undefined, 'fr-CA')).toBe('fr-CA');
	});

	it('joins pieces with a space only where the language has them', () => {
		expect(joinSpeech(['je dicte ', '', ' la suite'], 'fr-FR')).toBe('je dicte la suite');
		expect(joinSpeech(['こんにちは', '元気'], 'ja-JP')).toBe('こんにちは元気');
	});

	it('takes nothing back when the browser forgets what it heard', () => {
		const said = 'bonjour Gemma je te raconte ma journée';

		expect(followSpeech(said, '')).toEqual({ current: said, kept: '' });
		expect(followSpeech(said, 'bonjour Ge')).toEqual({ current: said, kept: '' });
		expect(followSpeech(said, 'et la suite')).toEqual({ current: 'et la suite', kept: said });
		expect(followSpeech(said, `${said} longue`).current).toBe(`${said} longue`);
		expect(followSpeech('bon jour', 'bonjour')).toEqual({ current: 'bonjour', kept: '' });
	});

	it('reads the best guess of each result', () => {
		expect(speechText([[{ transcript: 'un' }], [{ transcript: ' deux' }]], 'fr-FR')).toBe('un deux');
	});
});
