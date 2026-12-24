import { MessageRole, MessageType } from '#lib/enums/index.ts';
import type { DatabaseMessage } from '#lib/types/index.ts';

/** How full the context window was when a user message was written. */
export interface ContextMark {
	/** Tokens in the context after the last reply before the message. */
	used: number;
	/** Size of the context window. */
	total: number;
}

/**
 * The context usage a message written after `messages` goes with, by the same reckoning as the
 * context gauge. It is stored on the message, never worked out again: the text sent for a past
 * message must not change, or the server would have to read the conversation again from there.
 */
export function contextMarkAfter(
	messages: DatabaseMessage[],
	total: number | null
): ContextMark | undefined {
	if (!total) return undefined;

	const timings = messages.findLast(
		(m) => (m.role === MessageRole.ASSISTANT || m.type === MessageType.COMPACTION) && m.timings
	)?.timings;
	const used =
		(timings?.prompt_n ?? 0) + (timings?.cache_n ?? 0) + (timings?.predicted_n ?? 0);

	return used > 0 ? { total, used } : undefined;
}

/** The mark as the model reads it, e.g. `contexte : 45 230 / 204 800 jetons, 78 % libres`. */
export function formatContextMark({ total, used }: ContextMark): string {
	// plain spaces: the French thousands separator is a rarer character, spelled in several tokens
	const count = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
	const free = Math.max(0, Math.round((1 - used / total) * 100));

	return `contexte : ${count(used)} / ${count(total)} jetons, ${free} % libres`;
}
