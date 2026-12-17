<!--
	Reads a message aloud with the browser's own speechSynthesis voices. Strips markdown first
	so the voice does not read out asterisks, backticks or link syntax.
-->
<script lang="ts">
	import { ActionIcon } from '#lib/components/app/index.ts';
	import { Square, Volume2 } from '@lucide/svelte';

	interface Props {
		text: string;
	}

	let { text }: Props = $props();

	let isSpeaking = $state(false);
	let utterance: SpeechSynthesisUtterance | null = null;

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
			voices.find((voice) => voice.lang.startsWith('fr') && /female|femme/i.test(voice.name)) ??
			voices.find((voice) => voice.lang.startsWith('fr'))
		);
	}

	function toggle() {
		if (isSpeaking) {
			speechSynthesis.cancel();
			isSpeaking = false;

			return;
		}

		utterance = new SpeechSynthesisUtterance(toSpokenText(text));
		utterance.lang = 'fr-FR';
		utterance.voice = pickFrenchVoice() ?? null;
		utterance.onend = () => (isSpeaking = false);
		utterance.onerror = () => (isSpeaking = false);

		isSpeaking = true;
		speechSynthesis.speak(utterance);
	}
</script>

<ActionIcon
	class="size-5 text-muted-foreground hover:text-foreground"
	icon={isSpeaking ? Square : Volume2}
	onclick={toggle}
	tooltip={isSpeaking ? 'Stop' : 'Read aloud'}
/>
