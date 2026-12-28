/**
 * Where the reader was in a conversation they left for another page of the app, such as the models:
 * coming straight back puts them there again. One place is enough, and it serves once.
 */
let kept: { id: string; top: number } | null = null;

/** Called while the conversation is still on screen; nothing to keep for a reader at its end. */
export function keepReadingPlace(id: string | undefined, atEnd: boolean): void {
	kept = id && !atEnd ? { id, top: document.documentElement.scrollTop } : null;
}

export function takeReadingPlace(id: string): number | null {
	const top = kept?.id === id ? kept.top : null;

	kept = null;

	return top;
}
