/**
 * Erasing said aloud, in French: "efface ça", "efface les trois derniers mots", "efface la dernière
 * phrase", "efface tout". Only what is said alone, between two pauses, is taken for one of these:
 * the same words inside a sentence are part of the message.
 */

export type VoiceCommand =
	| { kind: 'all' }
	| { kind: 'last' }
	| { kind: 'sentence' }
	| { count: number; kind: 'words' };

const NUMBERS = ['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const NUMBER = `${NUMBERS.join('|')}|\\d{1,2}`;
const ERASE = '(?:efface[sz]?|effacer|effacé|supprime[sz]?|supprimer)';
const PATTERNS: [RegExp, (match: RegExpMatchArray) => VoiceCommand][] = [
	[new RegExp(`^${ERASE} (?:ça|cela)$`), () => ({ kind: 'last' })],
	[new RegExp(`^${ERASE} (?:tout|tous)(?: le (?:texte|message))?$`), () => ({ kind: 'all' })],
	[new RegExp(`^${ERASE} la dernière phrase$`), () => ({ kind: 'sentence' })],
	[new RegExp(`^${ERASE} le dernier mot$`), () => ({ count: 1, kind: 'words' })],
	[
		new RegExp(`^${ERASE} les (?:(${NUMBER}) derniers|derniers (${NUMBER})) mots$`),
		(match) => {
			const said = match[1] ?? match[2];
			const index = NUMBERS.indexOf(said);

			return { count: index >= 0 ? index + 1 : Number(said), kind: 'words' };
		}
	]
];

export function voiceCommand(said: string, lang: string): VoiceCommand | null {
	if (!/^fr\b/i.test(lang)) return null;

	const words = said
		.toLowerCase()
		.replace(/[.,;:!?…]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

	for (const [pattern, build] of PATTERNS) {
		const match = words.match(pattern);

		if (match) return build(match);
	}

	return null;
}

// a word takes the marks French sets apart from it, such as " ?", along
const LAST_WORD = /\s*[^\s]*[\p{L}\p{N}][^\s]*(?:\s+[^\s\p{L}\p{N}]+)*\s*$/u;
const LAST_SENTENCE = /[^.?!…\n]*[.?!…\s]*$/;

/** What is left of the text before the caret. */
export function eraseBefore(text: string, command: VoiceCommand): string {
	if (command.kind === 'all') return '';

	if (command.kind === 'words') {
		let left = text;

		for (let i = 0; i < command.count; i++) left = left.replace(LAST_WORD, '');

		return left;
	}

	return text.trimEnd().replace(LAST_SENTENCE, '').trimEnd();
}
