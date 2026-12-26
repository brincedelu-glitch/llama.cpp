/**
 * Punctuation said aloud, in French: "virgule" and "point d'interrogation" become the marks they
 * name. "point" alone stays a word, since most sentences that hold it mean the word; the
 * recogniser puts full stops by itself.
 */

interface Spoken {
	/** The mark, with the spaces French puts around it. */
	mark: string;
	/** What is said, or what recognisers often hear in its place. */
	said: string;
}

const SPOKEN: Spoken[] = [
	{ mark: ' ?', said: "(?:points?|pour)\\s+(?:d['’]\\s*|l['’]\\s*)?interrogations?" },
	{ mark: ' !', said: "(?:points?|pour)\\s+(?:d['’]\\s*|l['’]\\s*)?exclamations?" },
	{ mark: '…', said: 'points? de suspension|trois petits points' },
	{ mark: ' ;', said: 'point[ -]virgule' },
	{ mark: ' :', said: 'deux[ -]points' },
	{ mark: '.', said: 'point final' },
	// alone between two pauses, the word is the mark
	{ mark: '.', said: '(?<=[.?!…] )point(?=[.]|$)' },
	{ mark: ',', said: 'virgule' },
	{ mark: '\n', said: '(?:retour|aller|va|passe) à la ligne|à la ligne|nouvelle ligne' }
];

// the recogniser often sets its own marks around the word: they go with it
const PATTERNS = SPOKEN.map(({ mark, said }) => ({
	mark,
	// a new line leaves the mark that ends the line before it
	pattern: new RegExp(`${mark === '\n' ? '[\\s,]*' : '[\\s,.;:?!…]*'}(?<![\\p{L}\\p{N}])(?:${said})(?![\\p{L}\\p{N}])[,.;:?!…]*[ \\t]*`, 'giu')
}));

/** Marks a sentence goes on after, where the recogniser may have started a new one. */
const GOES_ON = /([,;:]) (\p{Lu}[\p{Ll}]*)(?=[\s'’])/gu;

/** Words that only have a capital at the start of a sentence, unlike a name. */
const COMMON_WORDS = new Set(
	(
		'alors après au aussi avec bon ça car ce ces cette c comme d dans de des donc du elle elles en ' +
		'est et il ils j je l la là le les leur ma mais même mes moi mon n ne non nous on ou où par ' +
		'parce pas pour puis qu quand que qui sa sans si s son sur t ta tes toi ton tout tu un une vous y'
	).split(' ')
);

const SENTENCE_START = /(^|[.?!…]\s+|\n)(\p{Ll})/gu;

/**
 * The dictated text as it goes into the message: spoken punctuation turned into marks, and a
 * capital at the start of each sentence. `before` is the text it follows.
 */
export function punctuateSpeech(text: string, before: string, lang: string): string {
	let result = text;

	if (/^fr\b/i.test(lang)) {
		for (const { mark, pattern } of PATTERNS)
			result = result.replace(pattern, mark === '\n' ? mark : `${mark} `);

		result = result.replace(GOES_ON, (all, mark: string, word: string) =>
			COMMON_WORDS.has(word.toLowerCase()) ? `${mark} ${word.toLowerCase()}` : all
		);
		result = result.replace(/^ +| +$/g, '');
	}

	const startsSentence = /(^|[.?!…]\s*|\n)$/.test(before);

	return result.replace(SENTENCE_START, (all, lead: string, letter: string, at: number) =>
		at === 0 && lead === '' && !startsSentence ? all : lead + letter.toUpperCase()
	);
}
