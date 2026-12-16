<script lang="ts">
	import { ActionIcon } from '@ggml-org/llama-ui/app/actions';
	import { Volume2, Square } from '@lucide/svelte';

	interface Props {
		text: string;
	}

	let { text }: Props = $props();

	let isSpeaking = $state(false);
	let utterance: SpeechSynthesisUtterance | null = null;

	// Markdown source read aloud as-is sounds odd (fences, links, stars); strip it down
	// to plain words before it reaches the synthesizer.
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
	class="text-muted-foreground hover:text-foreground"
	icon={isSpeaking ? Square : Volume2}
	onclick={toggle}
	tooltip={isSpeaking ? 'Stop' : 'Read aloud'}
/>
