<!--
	Reads a message aloud. Two engines, picked in Settings > Voice: the browser's own
	speechSynthesis voices (no setup, variable quality), or a local Supertonic TTS server
	(`supertonic serve`), which gives a consistent voice in French, English or Japanese and
	works the same way from a phone over Tailscale.

	With Supertonic, the message is cut into sentences and read clip by clip: the first
	sentence is synthesised and played straight away, and the next ones are fetched in the
	background while the earlier ones are playing, so a long message starts speaking in
	about half a second instead of waiting for the whole text.
-->
<script lang="ts" module>
	/** Stops what is being read, wherever its button is: one voice at a time. */
	let hush: (() => void) | null = null;
</script>

<script lang="ts">
	import { ActionIcon } from '#lib/components/app/index.ts';
	import { SETTINGS_KEYS } from '#lib/constants/index.ts';
	import { settingsStore } from '#lib/stores/index.ts';
	import { hasAppDictation } from '#lib/utils/browser-speech.ts';
	import { speechServerUrl } from '#lib/utils/speech-server.ts';
	import { leadInClip, leadInSeconds, withLeadIn } from '#lib/utils/speech-lead-in.ts';
	import { Loader2, Pause, Play, Volume2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	interface Props {
		/** What the button is called while it is silent. */
		label?: string;
		text: string;
	}

	let { label = 'Read aloud', text }: Props = $props();

	let isSpeaking = $state(false);
	let isPaused = $state(false);
	let isLoading = $state(false);
	let audioEl: HTMLAudioElement | null = null;
	let objectUrl: string | null = null;
	let abortController: AbortController | null = null;
	// Plays the lead-in while the first sentence is being made, so that wait is not lost.
	let wakeEl: HTMLAudioElement | null = null;
	let wakeUrl: string | null = null;
	let wakeStartedAt = 0;
	// Bumped on every reset, so a read-aloud loop still running can tell it was cancelled.
	let playbackRun = 0;
	// True while audioEl holds a clip that has not finished yet (false while waiting for
	// the next one), so a resume never replays a clip that already ended.
	let clipReady = false;
	// Ends the wait on the clip playing now: on its end, on an error, or on a reset.
	let finishClip: ((error?: Error) => void) | null = null;

	// Longest group of sentences sent in each request: the first chunk is one sentence,
	// then the chunks grow, so each one is ready before the one playing has ended.
	const CHUNK_LIMITS = [0, 100, 200, 300];
	// Going from the lead-in clip to the voice can swallow a few samples again.
	const MIN_LEAD_IN_SECONDS = 0.2;

	// an Android app's web view has no voices of its own: only the server can speak there
	const synthesis =
		typeof window !== 'undefined' && 'speechSynthesis' in window && !hasAppDictation()
			? window.speechSynthesis
			: null;

	let engine = $derived(
		synthesis ? String(settingsStore.config[SETTINGS_KEYS.TTS_ENGINE] ?? 'browser') : 'supertonic'
	);
	let serverUrl = $derived(
		speechServerUrl(settingsStore.config[SETTINGS_KEYS.TTS_SERVER_URL], location.hostname)
	);
	let voice = $derived(String(settingsStore.config[SETTINGS_KEYS.TTS_VOICE] ?? '') || 'F1');
	let lang = $derived(String(settingsStore.config[SETTINGS_KEYS.TTS_LANG] ?? '') || 'fr');

	function toSpokenText(markdown: string): string {
		return markdown
			.replace(/```[\s\S]*?```/g, '')
			.replace(/`([^`]+)`/g, '$1')
			.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
			.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
			.replace(/[*_#>~]/g, '')
			.trim();
	}

	// The first chunk is a single sentence, so the voice starts as soon as possible; the
	// following sentences are grouped (see CHUNK_LIMITS) so the speech stays natural.
	function splitIntoChunks(spoken: string): string[] {
		const sentences = spoken
			.split(/(?<=[.!?…:;])\s+|\n+/)
			.map((sentence) => sentence.trim())
			.filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));

		const chunks: string[] = [];
		let current = '';

		for (const sentence of sentences) {
			const limit = CHUNK_LIMITS[Math.min(chunks.length, CHUNK_LIMITS.length - 1)];

			if (current && current.length + 1 + sentence.length > limit) {
				chunks.push(current);
				current = sentence;
			} else {
				current = current ? `${current} ${sentence}` : sentence;
			}
		}

		if (current) chunks.push(current);

		return chunks;
	}

	function pickFrenchVoice(): SpeechSynthesisVoice | undefined {
		const voices = synthesis?.getVoices();

		return (
			voices?.find((v) => v.lang.startsWith('fr') && /female|femme/i.test(v.name)) ??
			voices?.find((v) => v.lang.startsWith('fr'))
		);
	}

	function clearMediaSession() {
		if (!('mediaSession' in navigator)) return;

		navigator.mediaSession.setActionHandler('play', null);
		navigator.mediaSession.setActionHandler('pause', null);
		navigator.mediaSession.metadata = null;
		navigator.mediaSession.playbackState = 'none';
	}

	function setMediaSessionPlaybackState(state: MediaSessionPlaybackState) {
		if ('mediaSession' in navigator) navigator.mediaSession.playbackState = state;
	}

	function startWake(seconds: number) {
		if (seconds <= 0) return;

		wakeStartedAt = 0;
		wakeUrl = URL.createObjectURL(leadInClip(seconds));
		wakeEl = new Audio(wakeUrl);
		wakeEl.loop = true;
		wakeEl.onplaying = () => {
			wakeStartedAt ||= performance.now();
		};
		// Not playing it only means the whole lead-in goes in front of the voice.
		wakeEl.play().catch(() => undefined);
	}

	function stopWake() {
		wakeEl?.pause();
		wakeEl = null;

		if (wakeUrl) URL.revokeObjectURL(wakeUrl);
		wakeUrl = null;
	}

	// What is left of the lead-in once the voice is there.
	function remainingLeadIn(seconds: number): number {
		if (seconds <= 0) return 0;

		const played = wakeStartedAt ? (performance.now() - wakeStartedAt) / 1000 : 0;

		return Math.max(seconds - played, MIN_LEAD_IN_SECONDS);
	}

	function cleanupAudio() {
		stopWake();

		if (audioEl) {
			audioEl.pause();
			audioEl.onended = null;
			audioEl.onerror = null;
			audioEl.onpause = null;
			audioEl.onplay = null;
			audioEl.onplaying = null;
			audioEl = null;
		}

		clipReady = false;
		finishClip?.();

		if (objectUrl) {
			URL.revokeObjectURL(objectUrl);
			objectUrl = null;
		}

		clearMediaSession();
	}

	// A full reset: used when loading is cancelled, playback finishes, or errors out.
	// A mid-playback click never calls this - it pauses instead, see togglePauseResume.
	function reset() {
		playbackRun++;
		abortController?.abort();
		abortController = null;

		synthesis?.cancel();
		cleanupAudio();

		isLoading = false;
		isSpeaking = false;
		isPaused = false;
	}

	function speakWithBrowser() {
		const utterance = new SpeechSynthesisUtterance(toSpokenText(text));

		utterance.lang = 'fr-FR';
		utterance.voice = pickFrenchVoice() ?? null;
		utterance.onend = () => {
			isSpeaking = false;
			isPaused = false;
		};
		utterance.onerror = () => {
			isSpeaking = false;
			isPaused = false;
		};
		// The OS can pause/resume speech on its own (an incoming call taking audio
		// focus, then giving it back or not) - these keep the button honest either way.
		utterance.onpause = () => {
			isSpeaking = false;
			isPaused = true;
		};
		utterance.onresume = () => {
			isSpeaking = true;
			isPaused = false;
		};

		isSpeaking = true;
		synthesis?.speak(utterance);
	}

	async function fetchChunk(chunk: string, signal: AbortSignal): Promise<Blob> {
		let response: Response;

		try {
			response = await fetch(`${serverUrl.replace(/\/$/, '')}/v1/tts`, {
				body: JSON.stringify({ lang, response_format: 'wav', text: chunk, voice }),
				headers: { 'content-type': 'application/json' },
				method: 'POST',
				signal
			});
		} catch (error) {
			if ((error as Error).name === 'AbortError') throw error;

			throw new Error(
				`Could not reach the Supertonic server at ${serverUrl} (${(error as Error).message})`
			);
		}

		if (!response.ok) {
			let message = `Supertonic server replied with ${response.status}`;

			try {
				const body = await response.json();

				if (body?.error?.message) message = `Supertonic server: ${body.error.message}`;
			} catch {
				// the error body was not JSON, keep the status-based message
			}

			throw new Error(message);
		}

		return response.blob();
	}

	// Puts one clip in the audio element and waits until it has finished playing.
	function playClip(blob: Blob): Promise<void> {
		return new Promise((resolve, reject) => {
			if (!audioEl) {
				resolve();

				return;
			}

			if (objectUrl) URL.revokeObjectURL(objectUrl);
			objectUrl = URL.createObjectURL(blob);

			finishClip = (error?: Error) => {
				finishClip = null;

				if (error) reject(error);
				else resolve();
			};

			audioEl.src = objectUrl;
			clipReady = true;

			// If the user paused while this clip was loading, it waits for a resume.
			if (!isPaused) {
				audioEl.play().catch((error: Error) => {
					// A pause that lands right as play() starts is not a failure.
					if (error.name !== 'AbortError') finishClip?.(error);
				});
			}
		});
	}

	async function speakWithSupertonic() {
		const chunks = splitIntoChunks(toSpokenText(text));

		if (chunks.length === 0) return;

		const run = ++playbackRun;

		isLoading = true;
		abortController = new AbortController();

		const { signal } = abortController;

		// Created now, during the click, so mobile browsers let it play sound later on.
		audioEl = new Audio();
		audioEl.onended = () => {
			clipReady = false;
			finishClip?.();
		};
		audioEl.onerror = () => {
			finishClip?.(new Error('Could not play the Supertonic audio'));
		};
		// The OS can pause/resume playback on its own (an incoming call taking audio
		// focus, then giving it back or not) - these keep the button honest either way.
		audioEl.onpause = () => {
			// The end of a clip also fires a pause event: that is not the user pausing.
			if (audioEl?.ended) return;

			isSpeaking = false;
			isPaused = true;
			setMediaSessionPlaybackState('paused');
		};
		audioEl.onplay = () => {
			isLoading = false;
			isSpeaking = true;
			isPaused = false;
			setMediaSessionPlaybackState('playing');
		};
		// The lead-in goes on until the voice's own clip is really playing.
		audioEl.onplaying = stopWake;

		if ('mediaSession' in navigator) {
			navigator.mediaSession.metadata = new MediaMetadata({
				artist: 'Gemma',
				title: 'Lecture a voix haute'
			});
			navigator.mediaSession.setActionHandler('play', resumePlayback);
			navigator.mediaSession.setActionHandler('pause', pausePlayback);
		}

		const leadIn = leadInSeconds(
			settingsStore.config[SETTINGS_KEYS.TTS_LEAD_IN],
			matchMedia('(pointer: coarse)').matches
		);

		startWake(leadIn);

		// The server synthesises one request at a time anyway, so the chunks are fetched
		// one after another, in the background, while the earlier ones are playing.
		const clips: Promise<Blob>[] = [];
		let previous: Promise<unknown> = Promise.resolve();

		for (const chunk of chunks) {
			const clip = previous.then(() => fetchChunk(chunk, signal));

			// Errors are handled in the loop below; this only keeps the ones never
			// reached (after a cancel or an earlier error) from being reported as unhandled.
			clip.catch(() => undefined);
			clips.push(clip);
			previous = clip;
		}

		try {
			for (const [index, clip] of clips.entries()) {
				let blob = await clip;

				if (index === 0) blob = await withLeadIn(blob, remainingLeadIn(leadIn));

				if (run !== playbackRun) return;

				await playClip(blob);

				if (run !== playbackRun) return;
			}

			reset();
		} catch (error) {
			if (run !== playbackRun) return;

			const aborted = (error as Error).name === 'AbortError';

			reset();

			if (!aborted) toast.error((error as Error).message);
		}
	}

	function resumePlayback() {
		if (engine === 'supertonic') {
			// Between two clips there is nothing to resume yet: the next clip starts
			// on its own when it arrives, since isPaused is about to be false.
			if (clipReady) void audioEl?.play();
		} else {
			synthesis?.resume();
		}

		// A fallback in case the native pause/resume event never fires on this
		// device - the listeners below correct this if they do.
		isSpeaking = true;
		isPaused = false;
	}

	function pausePlayback() {
		if (engine === 'supertonic') audioEl?.pause();
		else synthesis?.pause();

		isSpeaking = false;
		isPaused = true;
	}

	function togglePauseResume() {
		if (isPaused) resumePlayback();
		else pausePlayback();
	}

	function toggle() {
		if (isLoading) {
			reset();

			return;
		}

		if (isSpeaking || isPaused) {
			togglePauseResume();

			return;
		}

		if (hush !== reset) hush?.();

		hush = reset;

		if (engine === 'supertonic') void speakWithSupertonic();
		else speakWithBrowser();
	}
</script>

<ActionIcon
	class="size-6 text-muted-foreground hover:text-foreground"
	icon={isLoading ? Loader2 : isPaused ? Play : isSpeaking ? Pause : Volume2}
	onclick={toggle}
	tooltip={isLoading ? 'Cancel' : isPaused ? 'Resume' : isSpeaking ? 'Pause' : label}
/>
