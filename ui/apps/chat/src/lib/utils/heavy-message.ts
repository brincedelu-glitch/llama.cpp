/**
 * How much a message weighs before it is sent. A whole log pasted by mistake fills the model's
 * context for the rest of the conversation, so the user is asked first.
 */

import { FileTypeCategory } from '#lib/enums/index.ts';
import { TokenizeService } from '#lib/services/tokenize.service.ts';
import type { ChatUploadedFile } from '#lib/types/index.ts';
import { getFileTypeCategory } from '#lib/utils/index.ts';

/** From this many tokens on, a message is worth a question. */
export const HEAVY_TOKENS = 25_000;
/** Under this many characters no text reaches that: it is sent without counting. */
const COUNT_FROM_CHARS = 25_000;
/** The count is not worth making the user wait. */
const COUNT_TIMEOUT_MS = 3000;

/** A rough count: digits and marks take about a token each, letters about one for three. */
export function roughTokens(text: string): number {
	const others = text.match(/[^\p{L}\s]/gu)?.length ?? 0;

	return Math.round(others + (text.length - others) / 3.5);
}

/** The files whose text goes into the message, big enough to count. */
export function textFiles(files: ChatUploadedFile[]): ChatUploadedFile[] {
	return files.filter((file) => {
		if (file.workshop || file.mcpPrompt || !file.file) return false;

		const category = getFileTypeCategory(file.type);

		return category === FileTypeCategory.TEXT || category === null;
	});
}

export function mayBeHeavy(message: string, files: ChatUploadedFile[]): boolean {
	return (
		textFiles(files).reduce((sum, file) => sum + file.size, message.length) >= COUNT_FROM_CHARS
	);
}

export async function weigh(
	message: string,
	files: ChatUploadedFile[],
	model?: string | null
): Promise<number> {
	const texts = await Promise.all(textFiles(files).map(({ file }) => file.text().catch(() => '')));
	const text = [message, ...texts].join('\n');
	const late = new Promise<never>((_, reject) => setTimeout(reject, COUNT_TIMEOUT_MS));

	try {
		return await Promise.race([TokenizeService.count(text, model), late]);
	} catch {
		return roughTokens(text);
	}
}
