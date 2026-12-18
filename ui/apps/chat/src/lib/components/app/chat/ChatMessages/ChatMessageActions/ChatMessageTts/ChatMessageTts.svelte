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
	import { Loader2, Square, Volume2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	interface Props {
		text: string;
	}

	let { text }: Props = $props();

	let isSpeaking = $state(false);
	let isLoading = $state(false);
	let utterance: SpeechSynthesisUtterance | null = null;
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

	function cleanupAudio() {
		if (audioEl) {
			audioEl.pause();
			audioEl.onended = null;
			audioEl.onerror = null;
			audioEl = null;
		}

		if (objectUrl) {
			URL.revokeObjectURL(objectUrl);
			objectUrl = null;
		}
	}

	function stop() {
		abortController?.abort();
		abortController = null;

		speechSynthesis.cancel();
		cleanupAudio();

		isLoading = false;
		isSpeaking = false;
	}

	function speakWithBrowser() {
		utterance = new SpeechSynthesisUtterance(toSpokenText(text));
		utterance.lang = 'fr-FR';
		utterance.voice = pickFrenchVoice() ?? null;
		utterance.onend = () => (isSpeaking = false);
		utterance.onerror = () => (isSpeaking = false);

		isSpeaking = true;
		speechSynthesis.speak(utterance);
	}

	async function speakWithSupertonic() {
		isLoading = true;
		abortController = new AbortController();

		try {
			const response = await fetch(`${serverUrl.replace(/\/$/, '')}/v1/tts`, {
				body: JSON.stringify({ lang, text: toSpokenText(text), voice }),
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
			};
			audioEl.onerror = () => {
				cleanupAudio();
				isSpeaking = false;
				toast.error('Could not play the Supertonic audio');
			};

			isLoading = false;
			isSpeaking = true;
			await audioEl.play();
		} catch (error) {
			isLoading = false;
			isSpeaking = false;

			if ((error as Error).name !== 'AbortError') {
				toast.error(
					`Could not reach the Supertonic server at ${serverUrl} (${(error as Error).message})`
				);
			}
		}
	}

	function toggle() {
		if (isSpeaking || isLoading) {
			stop();

			return;
		}

		if (engine === 'supertonic') void speakWithSupertonic();
		else speakWithBrowser();
	}
</script>

<ActionIcon
	class="size-5 text-muted-foreground hover:text-foreground"
	icon={isLoading ? Loader2 : isSpeaking ? Square : Volume2}
	onclick={toggle}
	tooltip={isSpeaking || isLoading ? 'Stop' : 'Read aloud'}
/>
