<script lang="ts">
	// A character's small round picture, or the first letter of its name.
	interface Props {
		class?: string;
		name: string;
		src?: string;
	}

	let { class: className = 'size-10', name, src = '' }: Props = $props();
</script>

<span
	aria-hidden="true"
	class={[
		'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-body-sm font-medium text-muted-foreground select-none',
		className
	]}
>
	{#if src.startsWith('data:image/')}
		<img alt="" class="size-full object-cover" draggable="false" {src} />
	{:else}
		{[...name][0]?.toUpperCase() ?? '?'}
	{/if}
</span>
