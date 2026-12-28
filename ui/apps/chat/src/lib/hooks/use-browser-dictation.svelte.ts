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
	hasAppDictation,
	joinSpeech,
	type LocalSpeechOptions,
	speechLanguage,
	type SpeechResults,
	speechText
} from '#lib/utils/browser-speech.ts';
import { punctuateSpeech } from '#lib/utils/spoken-punctuation.ts';
import { eraseBefore, type VoiceCommand, voiceCommand } from '#lib/utils/voice-commands.ts';
import { openVoiceMeter, type VoiceMeter } from '#lib/utils/voice-meter.ts';
import { onDestroy } from 'svelte';
import { toast } from 'svelte-sonner';

const MESSAGE = {
	denied: 'The browser may not use the microphone. Allow it from the icon beside the address.',
	downloading: (lang: string) =>
		`Downloading the ${lang} speech pack, once. Dictation starts after.`,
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
/** A session that has not opened the microphone by then, or heard nothing of this much voice, is deaf. */
const OPEN_TIMEOUT_MS = 4000;
const UNHEARD_VOICE_MS = 1800;
/** How often a deaf session is replaced before it is left to itself. */
const MAX_REVIVALS = 2;
/** How long a session that is dropped may take to say it ended. */
const DROP_TIMEOUT_MS = 800;

/** The message field, with what dictating over a selection and erasing by voice take. */
export interface BrowserDictationTarget extends DictationTarget {
	getSelectionRange: () => { from: number; to: number };
	/** One edit the user can undo, reported back like typing. */
	replaceText: (value: string, caret: number) => void;
}

type State = 'idle' | 'starting' | 'listening' | 'finishing';

export function useBrowserDictation(target: BrowserDictationTarget) {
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
	// the words have their place in the message. They take it when the first one comes: at the caret,
	// or over what is selected then
	let isPlaced = false;
	// the user went elsewhere in the message: the session under way ends where it was writing, and
	// what is said next goes where they are
	let isLeaving = false;
	// set around dictation's own edits, which come back like the user's
	let isOwnEdit = false;
	// bumped when a dictation ends, so what is still on its way is dropped
	let run = 0;
	let finishTimer: ReturnType<typeof setTimeout> | undefined;
	// hears whether someone speaks, to notice a session that listens and recognises nothing
	let meter: VoiceMeter | null = null;
	let revivals = 0;
	let watchTimer: ReturnType<typeof setTimeout> | undefined;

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

		// opened first and kept open: the session then starts on a microphone that is already awake
		const opened = hasAppDictation() ? null : await openVoiceMeter();

		if (id !== run) {
			opened?.close();

			return;
		}

		meter = opened;
		revivals = 0;
		heard = [];
		isPlaced = false;
		isLeaving = false;
		listen(Recognition, id, online, 0);
	}

	/** An edit of dictation's own, that the user can undo. */
	function edit(next: string, at: number) {
		isOwnEdit = true;
		target.replaceText(next, at);
		isOwnEdit = false;
	}

	/** Takes the place of the selection, if there is one. */
	function place() {
		const value = target.getValue();
		const { from, to } = target.getSelectionRange();

		if (from < to) edit(value.slice(0, from) + value.slice(to), from);

		before = value.slice(0, from);
		dictation.begin({ at: from });
		isPlaced = true;
	}

	/** Leaves the text as the user's; what is said next finds a place of its own. */
	function unplace() {
		dictation.release();
		heard = [];
		current = '';
		isPlaced = false;
	}

	/** Writes what was heard so far, the caret after it. */
	function write(speech: string) {
		if (!isPlaced) {
			if (!speech.trim()) return;

			place();
		}

		dictation.write(punctuateSpeech(speech, before, lang));

		if (!isLeaving) target.setCaretOffset(dictation.end);
	}

	/** False when there is nothing to erase: the words are then part of the message. */
	function erase(command: VoiceCommand): boolean {
		const { from, to } = target.getSelectionRange();
		const value = target.getValue();

		if (!isPlaced && from < to) {
			edit(value.slice(0, from) + value.slice(to), from);

			return true;
		}

		// what was said last, as long as dictation still holds it; else the sentence before the caret
		if (command.kind === 'last' && isPlaced && heard.length > 0) {
			heard.pop();
			write(joinSpeech(heard, lang));

			return true;
		}

		const start = value.slice(0, from);
		const left = eraseBefore(start, command);
		const rest = command.kind === 'all' ? '' : value.slice(from);

		if (left + rest === value) return false;

		unplace();
		edit(left + rest, left.length);

		return true;
	}

	/** The user edited the message, or went elsewhere in it. */
	function leave() {
		if (!isPlaced || isLeaving || (state !== 'listening' && state !== 'starting')) return;

		const session = recognition;

		isLeaving = true;
		session?.stop();
		clearTimeout(watchTimer);
		watchTimer = setTimeout(() => {
			if (isLeaving && recognition === session) session?.abort();
		}, FINISH_TIMEOUT_MS);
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
		let hasResult = false;
		let isDropped = false;
		let hasLeft = false;
		// results already dealt with: a command, and what was said before it
		let taken = 0;
		let pieces: string[] = [];

		/** Replaces a deaf session, as turning the microphone off and on again does. */
		const revive = (why: string) => {
			if (id !== run || recognition !== session || state === 'finishing') return;

			if (isDropped || hasResult || revivals >= MAX_REVIVALS) return;

			revivals++;
			isDropped = true;
			state = 'starting';
			console.info(`[dictation] ${why}: listening again (${revivals}/${MAX_REVIVALS})`);
			clearTimeout(watchTimer);
			watchTimer = setTimeout(next, DROP_TIMEOUT_MS);
			session.abort();
		};
		const next = () => {
			clearTimeout(watchTimer);

			if (id === run && recognition === session) listen(Speech, id, online, shortSessions);
		};

		clearTimeout(watchTimer);
		watchTimer = setTimeout(() => revive('the microphone did not open'), OPEN_TIMEOUT_MS);
		meter?.unwatch();

		current = '';
		recognition = session;
		session.lang = lang;
		session.continuous = true;
		session.interimResults = true;

		if (!online) {
			session.processLocally = true;

			if (quality && 'quality' in session) session.quality = quality;
		}

		// only now does it hear: the button must not say so any earlier
		session.onaudiostart = () => {
			if (id !== run || recognition !== session || isDropped) return;

			clearTimeout(watchTimer);

			if (state === 'starting') state = 'listening';

			meter?.watch(UNHEARD_VOICE_MS, () => revive('a voice, and no words'));
		};
		session.onresult = ({ results }) => {
			if (id !== run || recognition !== session || isDropped) return;

			hasResult = true;
			revivals = 0;

			for (let i = taken; i < results.length; i++) {
				const command = commandIn(results, i);

				if (!command || isLeaving) continue;

				// still being said: not shown, it may be the start of a sentence
				if (!results[i].isFinal) break;

				for (let j = taken; j < i; j++) heard.push(speechText([results[j]], lang));

				current = '';
				taken = i + 1;

				if (!erase(command)) heard.push(speechText([results[i]], lang));
			}

			const shown = Array.from(results).slice(taken);

			if (
				shown.length > 0 &&
				!shown[shown.length - 1].isFinal &&
				commandIn(shown, shown.length - 1)
			)
				shown.pop();

			const heardNow = followSpeech(current, speechText(shown, lang));

			if (heardNow.kept) heard.push(heardNow.kept);

			current = heardNow.current;
			pieces = shown.map((result) => speechText([result], lang)).filter(Boolean);
			write(joinSpeech([...heard, current], lang));
		};
		session.onerror = ({ error }) => {
			// a silence, or the stop itself, is no failure
			if (error !== 'no-speech' && error !== 'aborted') failure = error;
		};
		session.onend = () => {
			if (id !== run || recognition !== session) return;

			if (isDropped) return next();

			clearTimeout(watchTimer);

			// kept as they were said, one by one, for "efface ça"
			if (joinSpeech(pieces, lang) === current) heard.push(...pieces);
			else if (current) heard.push(current);

			current = '';

			if (isLeaving) {
				unplace();
				isLeaving = false;
				hasLeft = true;
			}

			const short = !hasLeft && Date.now() - startedAt < SHORT_SESSION_MS ? shortSessions + 1 : 0;
			const isOn = state === 'listening' || state === 'starting';

			if (isOn && !failure && short < MAX_SHORT_SESSIONS) {
				listen(Speech, id, online, short);

				return;
			}

			if (isOn) report(failure);

			end();
		};

		try {
			session.start();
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
		clearTimeout(watchTimer);
		meter?.close();
		meter = null;
		recognition?.abort();
		recognition = null;
		state = 'idle';

		if (!dictation.active) return;

		if (placeCaret && !isLeaving) void dictation.finish({ liveText: null, transcript: null });
		else dictation.release();
	}

	const commandIn = (results: SpeechResults, index: number) =>
		voiceCommand(results[index][0]?.transcript ?? '', lang);

	/** Stops listening; the last words still come in. */
	function stop() {
		if (state === 'starting' && !isPlaced) end();

		if (state !== 'listening' && state !== 'starting') return;

		state = 'finishing';
		finishTimer = setTimeout(end, FINISH_TIMEOUT_MS);
		recognition?.stop();
	}

	onDestroy(() => end({ placeCaret: false }));

	return {
		/** The user placed the caret or selected something: what is said next goes there. */
		caretMoved: leave,
		/** Follows an edit the user typed while dictation writes into the message. */
		edited: () => {
			dictation.edited();

			if (!isOwnEdit) leave();
		},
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
