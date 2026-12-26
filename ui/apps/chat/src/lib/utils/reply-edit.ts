import { REASONING_TAGS } from '#lib/constants/index.ts';

/** A reply as it is edited: one text, its reasoning first, between tags. */
export interface ReplyParts {
	content: string;
	reasoningContent?: string;
}

const REASONING = new RegExp(`^\\s*${REASONING_TAGS.START}\\n?([\\s\\S]*?)\\n?${REASONING_TAGS.END}\\n*`);

/** Without its tags a text is all answer; the spaces it ends with stay, "Continue" goes on from them. */
export function readEditedReply(text: string): ReplyParts {
	const match = text.match(REASONING);

	if (!match) return { content: text };

	return { content: text.slice(match[0].length), reasoningContent: match[1].trim() || undefined };
}

export function writeEditedReply({ content, reasoningContent }: ReplyParts): string {
	// a reply edited before the two were told apart has its reasoning in its text as well
	const read = readEditedReply(content);
	const reasoning = reasoningContent || read.reasoningContent;

	return reasoning
		? `${REASONING_TAGS.START}\n${reasoning}\n${REASONING_TAGS.END}\n\n${read.content}`
		: read.content;
}
