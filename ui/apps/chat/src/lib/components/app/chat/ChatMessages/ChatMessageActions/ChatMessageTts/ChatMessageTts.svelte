<!--
	Reads a message aloud. Two engines, picked in Settings > Voice: the browser's own
	speechSynthesis voices (no setup, variable quality), or a local Supertonic TTS server
	(`supertonic serve`), which gives a consistent voice in French, English or Japanese and
	works the same way from a phone over Tailscale.
-->
<script lang="ts">
	import { ActionIcon } from '#lib/components/app/index.ts';
	import { SETTINGS_KEYS } from '#lib/constants/index.ts';
	import { settingsStore } from '#lib/stores/index.ts';
	import { Loader2, Pause, Play, Volume2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	interface Props {
		text: string;
	}

	let { text }: Props = $props();

	let isSpeaking = $state(false);
	let isPaused = $state(false);
	let isLoading = $state(false);
	let audioEl: HTMLAudioElement | null = null;
	let objectUrl: string | null = null;
	let abortController: AbortController | null = null;

	let engine = $derived(String(settingsStore.config[SETTINGS_KEYS.TTS_ENGINE] ?? 'browser'));
	let serverUrl = $derived(
		String(settingsStore.config[SETTINGS_KEYS.TTS_SERVER_URL] ?? '') || 'http://127.0.0.1:7788'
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

	function pickFrenchVoice(): SpeechSynthesisVoice | undefined {
		const voices = speechSynthesis.getVoices();

		return (
			voices.find((v) => v.lang.startsWith('fr') && /female|femme/i.test(v.name)) ??
			voices.find((v) => v.lang.startsWith('fr'))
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

	function cleanupAudio() {
		if (audioEl) {
			audioEl.pause();
			audioEl.onended = null;
			audioEl.onerror = null;
			audioEl.onpause = null;
			audioEl.onplay = null;
			audioEl = null;
		}

		if (objectUrl) {
			URL.revokeObjectURL(objectUrl);
			objectUrl = null;
		}

		clearMediaSession();
	}

	// A full reset: used when loading is cancelled, playback finishes, or errors out.
	// A mid-playback click never calls this - it pauses instead, see togglePauseResume.
	function reset() {
		abortController?.abort();
		abortController = null;

		speechSynthesis.cancel();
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
		speechSynthesis.speak(utterance);
	}

	async function speakWithSupertonic() {
		isLoading = true;
		abortController = new AbortController();

		try {
			const response = await fetch(`${serverUrl.replace(/\/$/, '')}/v1/tts`, {
				body: JSON.stringify({ format: 'ogg', lang, text: toSpokenText(text), voice }),
				headers: { 'content-type': 'application/json' },
				method: 'POST',
				signal: abortController.signal
			});

			if (!response.ok) {
				let message = `Supertonic server replied with ${response.status}`;

				try {
					const body = await response.json();

					if (body?.error?.message) message = body.error.message;
				} catch {
					// the error body was not JSON, keep the status-based message
				}

				throw new Error(message);
			}

			const blob = await response.blob();

			objectUrl = URL.createObjectURL(blob);
			audioEl = new Audio(objectUrl);
			audioEl.onended = () => {
				cleanupAudio();
				isSpeaking = false;
				isPaused = false;
			};
			audioEl.onerror = () => {
				cleanupAudio();
				isSpeaking = false;
				isPaused = false;
				toast.error('Could not play the Supertonic audio');
			};
			// The OS can pause/resume playback on its own (an incoming call taking audio
			// focus, then giving it back or not) - these keep the button honest either way.
			audioEl.onpause = () => {
				isSpeaking = false;
				isPaused = true;
				setMediaSessionPlaybackState('paused');
			};
			audioEl.onplay = () => {
				isSpeaking = true;
				isPaused = false;
				setMediaSessionPlaybackState('playing');
			};

			if ('mediaSession' in navigator) {
				navigator.mediaSession.metadata = new MediaMetadata({
					artist: 'Gemma',
					title: 'Lecture a voix haute'
				});
				navigator.mediaSession.setActionHandler('play', resumePlayback);
				navigator.mediaSession.setActionHandler('pause', pausePlayback);
			}

			isLoading = false;
			isSpeaking = true;
			await audioEl.play();
		} catch (error) {
			isLoading = false;
			isSpeaking = false;
			isPaused = false;

			if ((error as Error).name !== 'AbortError') {
				toast.error(
					`Could not reach the Supertonic server at ${serverUrl} (${(error as Error).message})`
				);
			}
		}
	}

	function resumePlayback() {
		if (engine === 'supertonic') void audioEl?.play();
		else speechSynthesis.resume();

		// A fallback in case the native pause/resume event never fires on this
		// device - the listeners below correct this if they do.
		isSpeaking = true;
		isPaused = false;
	}

	function pausePlayback() {
		if (engine === 'supertonic') audioEl?.pause();
		else speechSynthesis.pause();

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

		if (engine === 'supertonic') void speakWithSupertonic();
		else speakWithBrowser();
	}
</script>

<ActionIcon
	class="size-6 text-muted-foreground hover:text-foreground"
	icon={isLoading ? Loader2 : isPaused ? Play : isSpeaking ? Pause : Volume2}
	onclick={toggle}
	tooltip={isLoading ? 'Cancel' : isPaused ? 'Resume' : isSpeaking ? 'Pause' : 'Read aloud'}
/>
