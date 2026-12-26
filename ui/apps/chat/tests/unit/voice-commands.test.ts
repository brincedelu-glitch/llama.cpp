import { eraseBefore, voiceCommand } from '#lib/utils/voice-commands.ts';
import { describe, expect, it } from 'vitest';

const fr = (said: string) => voiceCommand(said, 'fr-FR');

describe('voice commands', () => {
	it('knows what is said alone', () => {
		expect(fr('Efface ça.')).toEqual({ kind: 'last' });
		expect(fr(' effacer tout')).toEqual({ kind: 'all' });
		expect(fr('Efface la dernière phrase')).toEqual({ kind: 'sentence' });
		expect(fr('efface le dernier mot')).toEqual({ count: 1, kind: 'words' });
		expect(fr('Efface les trois derniers mots.')).toEqual({ count: 3, kind: 'words' });
		expect(fr('efface les 12 derniers mots')).toEqual({ count: 12, kind: 'words' });
	});

	it('leaves the same words alone inside a sentence, or in another language', () => {
		expect(fr('efface tout le dossier')).toBeNull();
		expect(fr("tu peux efface ça s'il te plaît")).toBeNull();
		expect(fr('efface')).toBeNull();
		expect(voiceCommand('efface ça', 'en-US')).toBeNull();
	});

	it('erases from the caret back', () => {
		const words = (text: string, count: number) => eraseBefore(text, { count, kind: 'words' });

		expect(words('je pars demain matin', 2)).toBe('je pars');
		expect(words("tu viens aujourd'hui ?", 1)).toBe('tu viens');
		expect(words('deux mots', 5)).toBe('');
		expect(eraseBefore('Bonjour. Je pars demain.', { kind: 'sentence' })).toBe('Bonjour.');
		expect(eraseBefore('Tu viens ? Je pars', { kind: 'sentence' })).toBe('Tu viens ?');
		expect(eraseBefore('Une seule', { kind: 'sentence' })).toBe('');
	});
});
