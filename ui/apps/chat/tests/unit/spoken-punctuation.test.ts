import { punctuateSpeech } from '#lib/utils/spoken-punctuation.ts';
import { describe, expect, it } from 'vitest';

const fr = (text: string, before = '') => punctuateSpeech(text, before, 'fr-FR');

describe('spoken punctuation', () => {
	it('turns the marks said into marks, whatever the recogniser set around them', () => {
		expect(fr("concernant le micro, virgule. J'ai essayé")).toBe("Concernant le micro, j'ai essayé");
		expect(fr("tu es passée par quelle API pour interrogation? Il n'est pas là")).toBe(
			"Tu es passée par quelle API ? Il n'est pas là"
		);
		expect(fr("c'est possible point d'interrogation")).toBe("C'est possible ?");
		expect(fr('bravo point d’exclamation à la ligne et voilà')).toBe('Bravo !\nEt voilà');
		expect(fr('une chose deux points le micro point-virgule la suite')).toBe(
			'Une chose : le micro ; la suite'
		);
	});

	it('takes a point said alone for a full stop', () => {
		expect(fr('Je finis à 6h. Point. Même si')).toBe('Je finis à 6h. Même si');
		expect(fr('Voilà. Point important')).toBe('Voilà. Point important');
	});

	it('leaves words and names alone', () => {
		expect(fr('un point important sur les virgules')).toBe('Un point important sur les virgules');
		expect(fr('coucou virgule. William est là')).toBe('Coucou, William est là');
	});

	it('starts a sentence with a capital, unless it goes on from the text before', () => {
		expect(fr('la suite', 'Le début')).toBe('la suite');
		expect(fr('la suite', 'Le début. ')).toBe('La suite');
		expect(punctuateSpeech('hello. comma', '', 'en-US')).toBe('Hello. Comma');
	});
});
