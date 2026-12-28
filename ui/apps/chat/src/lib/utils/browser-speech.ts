/** The browser's own speech recognition, as far as dictation uses it; TypeScript has no types for it. */
export interface BrowserSpeechRecognition extends EventTarget {
	continuous: boolean;
	interimResults: boolean;
	lang: string;
	/** Recognise on this computer only; absent from browsers that always use their online service */
	processLocally?: boolean;
	/** How demanding the speech is, where the browser tells one from another */
	quality?: SpeechQuality;
	/** The microphone is open and what is said from now on is heard */
	onaudiostart: (() => void) | null;
	onend: (() => void) | null;
	onerror: ((event: { error: string }) => void) | null;
	onresult: ((event: { results: SpeechResults }) => void) | null;
	abort(): void;
	start(): void;
	stop(): void;
}

export type SpeechResults = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;

type SpeechQuality = 'command' | 'conversation' | 'dictation';

/** What to look for on this computer, or to download. */
export interface LocalSpeechOptions {
	langs: string[];
	processLocally: boolean;
	/** `command` by default, meant for a few words at a time */
	quality?: SpeechQuality;
}

type LocalAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';

export interface BrowserSpeechRecognitionClass {
	new (): BrowserSpeechRecognition;
	available?(options: LocalSpeechOptions): Promise<LocalAvailability>;
	install?(options: LocalSpeechOptions): Promise<boolean>;
}

export function browserSpeechRecognition(): BrowserSpeechRecognitionClass | null {
	if (typeof window === 'undefined') return null;

	const scope = window as unknown as Record<string, BrowserSpeechRecognitionClass | undefined>;

	return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

/**
 * Whether the page runs in the Android app, which listens for it with the phone's own recognition.
 * The app then holds the microphone, so the page needs neither https nor a microphone of its own.
 */
export function hasAppDictation(): boolean {
	return typeof window !== 'undefined' && 'GemmaDictee' in window;
}

/** Regions for the languages given without one: recognition wants a full tag such as fr-FR. */
const LANGUAGE_REGIONS: Record<string, string> = {
	de: 'de-DE',
	en: 'en-US',
	es: 'es-ES',
	fr: 'fr-FR',
	it: 'it-IT',
	ja: 'ja-JP',
	ko: 'ko-KR',
	pt: 'pt-PT',
	zh: 'zh-CN'
};

/** The language to listen for: the one set for transcription, or else the browser's. */
export function speechLanguage(setting: unknown, browserLanguage: string): string {
	const tag = String(setting ?? '').trim() || browserLanguage || 'en';

	return LANGUAGE_REGIONS[tag.toLowerCase()] ?? tag;
}

/** Languages written without spaces between words. */
const UNSPACED_LANGUAGE = /^(ja|zh|th)\b/i;

/** Puts pieces of recognised speech together, with a space where the language has them. */
export function joinSpeech(pieces: string[], lang: string): string {
	return pieces
		.map((piece) => piece.trim())
		.filter(Boolean)
		.join(UNSPACED_LANGUAGE.test(lang) ? '' : ' ');
}

/** Below this, a text that shrinks is a correction of its first words */
const SHORT_SPEECH_CHARS = 20;
const SAME_START_CHARS = 8;

/**
 * What to keep of a session that heard `before` and now says `now`. The text grows and gets
 * corrected, but a browser may also hand over an empty or restarted list, at the end of a sentence
 * for one: that takes nothing back. `kept` is speech to put aside, since `current` starts anew.
 */
export function followSpeech(before: string, now: string): { current: string; kept: string } {
	if (!now.trim()) return { current: before, kept: '' };

	if (before.length < SHORT_SPEECH_CHARS || now.length * 2 >= before.length)
		return { current: now, kept: '' };

	const start = (text: string) => text.trim().slice(0, SAME_START_CHARS).toLowerCase();

	return start(before) === start(now)
		? { current: before, kept: '' }
		: { current: now, kept: before };
}

/** The text of a recognition session so far, its last words still open to change. */
export function speechText(results: SpeechResults, lang: string): string {
	return joinSpeech(
		Array.from(results, (result) => result[0]?.transcript ?? ''),
		lang
	);
}
