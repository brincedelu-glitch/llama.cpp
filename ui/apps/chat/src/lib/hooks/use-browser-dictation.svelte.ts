/**
 * Dictation by the browser's own speech recognition, for a chat model that does not hear: the
 * words stream into the message at the caret, and the user reads them over before sending.
 *
 * It listens on this computer, with a language pack the browser downloads once. The browser's
 * online service, which gets the voice, is only used once the user has turned it on.
 */

import { createDictation, type DictationTarget } from '@ggml-org/llama-voice';
import { SETTINGS_KEYS } from '#lib/constants/index.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import {
	type BrowserSpeechRecognition,
	browserSpeechRecognition,
	type BrowserSpeechRecognitionClass,
	followSpeech,
	joinSpeech,
	type LocalSpeechOptions,
	speechLanguage,
	speechText
} from '#lib/utils/browser-speech.ts';
import { punctuateSpeech } from '#lib/utils/spoken-punctuation.ts';
import { onDestroy } from 'svelte';
import { toast } from 'svelte-sonner';

const MESSAGE = {
	denied: 'The browser may not use the microphone. Allow it from the icon beside the address.',
	downloading: (lang: string) => `Downloading the ${lang} speech pack, once. Dictation starts after.`,
	failed: 'Dictation stopped.',
	noLocal: (lang: string) => `This browser can't recognise ${lang} on this computer.`,
	noLocalMore: "Its online service can, but your voice then goes to the browser's maker.",
	noMicrophone: 'No microphone found.',
	offline: "The browser's speech service can't be reached.",
	useOnline: 'Use online'
};

/** Recognition ends by itself after a silence; one that ends at once, this often, is broken. */
const SHORT_SESSION_MS = 500;
const MAX_SHORT_SESSIONS = 3;

/** How long the last words may take to come once dictation is stopped. */
const FINISH_TIMEOUT_MS = 2000;

type State = 'idle' | 'starting' | 'listening' | 'finishing';

export function useBrowserDictation(target: DictationTarget) {
	const Recognition = browserSpeechRecognition();
	const dictation = createDictation(target);

	let state = $state<State>('idle');
	let recognition: BrowserSpeechRecognition | null = null;
	// what the sessions that ended have heard, and what the current one has
	let heard: string[] = [];
	let current = '';
	let lang = '';
	let quality: LocalSpeechOptions['quality'];
	// the message before the dictated text, to tell whether that starts a sentence
	let before = '';
	// where the caret was left by the last words written; elsewhere, the user has put it there
	let caret = -1;
	// bumped when a dictation ends, so what is still on its way is dropped
	let run = 0;
	let finishTimer: ReturnType<typeof setTimeout> | undefined;

	/** Whether it can listen on this computer, in the best quality there is. */
	async function prepareLocal(Speech: BrowserSpeechRecognitionClass): Promise<boolean> {
		const options: LocalSpeechOptions = { langs: [lang], processLocally: true };

		if (await prepareQuality(Speech, { ...options, quality: 'dictation' })) {
			quality = 'dictation';

			return true;
		}

		quality = undefined;

		return prepareQuality(Speech, options);
	}

	/** Downloads the language pack if need be. */
	async function prepareQuality(
		Speech: BrowserSpeechRecognitionClass,
		options: LocalSpeechOptions
	): Promise<boolean> {

		try {
			const status = (await Speech.available?.(options)) ?? 'unavailable';

			if (status === 'available') return true;

			if (status === 'unavailable' || !Speech.install) return false;

			const note = toast.loading(MESSAGE.downloading(lang), { duration: Infinity });

			try {
				return await Speech.install(options);
			} finally {
				toast.dismiss(note);
			}
		} catch {
			return false;
		}
	}

	function offerOnline() {
		toast.error(MESSAGE.noLocal(lang), {
			action: {
				label: MESSAGE.useOnline,
				onClick: () => {
					settingsStore.updateConfig(SETTINGS_KEYS.DICTATION_ONLINE, true);
					void start();
				}
			},
			description: MESSAGE.noLocalMore,
			duration: 15000
		});
	}

	async function start() {
		if (!Recognition || state !== 'idle') return;

		const id = ++run;
		const online = settingsStore.config[SETTINGS_KEYS.DICTATION_ONLINE] === true;

		lang = speechLanguage(
			settingsStore.config[SETTINGS_KEYS.VOICE_TRANSCRIPTION_LANGUAGE],
			navigator.language
		);
		state = 'starting';

		if (!online) {
			const ready = await prepareLocal(Recognition);

			// stopped while the pack downloaded
			if (id !== run) return;

			if (!ready) {
				state = 'idle';
				offerOnline();

				return;
			}
		}

		heard = [];
		before = target.getValue().slice(0, target.getCaretOffset());
		caret = target.getCaretOffset();
		dictation.begin();
		listen(Recognition, id, online, 0);
	}

	/** Writes what was heard so far; the caret goes along unless the user has moved it. */
	function write(speech: string) {
		const follows = target.getCaretOffset() === caret;

		dictation.write(punctuateSpeech(speech, before, lang));

		if (follows) {
			caret = dictation.end;
			target.setCaretOffset(caret);
		}
	}

	/** One recognition session; another follows when the browser ends it on a silence. */
	function listen(
		Speech: BrowserSpeechRecognitionClass,
		id: number,
		online: boolean,
		shortSessions: number
	) {
		const session = new Speech();
		const startedAt = Date.now();

		let failure: string | null = null;

		current = '';
		recognition = session;
		session.lang = lang;
		session.continuous = true;
		session.interimResults = true;

		if (!online) {
			session.processLocally = true;

			if (quality && 'quality' in session) session.quality = quality;
		}

		session.onresult = ({ results }) => {
			if (id !== run) return;

			const heardNow = followSpeech(current, speechText(results, lang));

			if (heardNow.kept) heard.push(heardNow.kept);

			current = heardNow.current;
			write(joinSpeech([...heard, current], lang));
		};
		session.onerror = ({ error }) => {
			// a silence, or the stop itself, is no failure
			if (error !== 'no-speech' && error !== 'aborted') failure = error;
		};
		session.onend = () => {
			if (id !== run) return;

			heard.push(current);
			current = '';

			const short = Date.now() - startedAt < SHORT_SESSION_MS ? shortSessions + 1 : 0;

			if (state === 'listening' && !failure && short < MAX_SHORT_SESSIONS) {
				listen(Speech, id, online, short);

				return;
			}

			if (state === 'listening') report(failure);

			end();
		};

		try {
			session.start();
			state = 'listening';
		} catch {
			report(null);
			end();
		}
	}

	function report(error: string | null) {
		if (error === 'language-not-supported') offerOnline();
		else if (error === 'not-allowed' || error === 'service-not-allowed')
			toast.error(MESSAGE.denied);
		else if (error === 'audio-capture') toast.error(MESSAGE.noMicrophone);
		else if (error === 'network') toast.error(MESSAGE.offline);
		else toast.error(MESSAGE.failed);
	}

	/** Leaves the text as it is and lets go of the microphone. */
	function end({ placeCaret = true } = {}) {
		run++;
		clearTimeout(finishTimer);
		recognition?.abort();
		recognition = null;
		state = 'idle';

		if (!dictation.active) return;

		if (placeCaret) void dictation.finish({ liveText: null, transcript: null });
		else dictation.release();
	}

	/** Stops listening; the last words still come in. */
	function stop() {
		if (state === 'starting') end();

		if (state !== 'listening') return;

		state = 'finishing';
		finishTimer = setTimeout(end, FINISH_TIMEOUT_MS);
		recognition?.stop();
	}

	onDestroy(() => end({ placeCaret: false }));

	return {
		/** Follows an edit the user typed while dictation writes into the message. */
		edited: () => dictation.edited(),
		/** Ends it now, with the words shown: the message is being sent. */
		end: () => end({ placeCaret: false }),
		get isActive() {
			return state !== 'idle';
		},
		get isStarting() {
			return state === 'starting';
		},
		/** Whether this browser has speech recognition at all. */
		isSupported: Recognition !== null,
		stop,
		toggle: () => (state === 'idle' ? void start() : stop())
	};
}
