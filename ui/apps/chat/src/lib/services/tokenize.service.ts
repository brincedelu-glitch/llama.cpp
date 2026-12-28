/**
 * TokenizeService - Counts tokens with a model's own tokenizer, through /tokenize
 *
 * Stateless; the context breakdown caches what it asks for.
 */

import { API_TOKENIZE } from '#lib/constants/index.ts';
import { apiPost } from '#lib/utils/index.ts';

export class TokenizeService {
	/**
	 * @param content - The text to count
	 * @param model - The model whose tokenizer counts it; a router needs it, a lone server ignores it
	 * @returns How many tokens the text takes
	 */
	static async count(content: string, model?: string | null): Promise<number> {
		const { tokens } = await apiPost<{ tokens: unknown[] }>(API_TOKENIZE, {
			content,
			...(model ? { model } : {})
		});

		return tokens.length;
	}

	/** The ids of the markers the model has as a single token; the others are left out. */
	static async idsOf(markers: readonly string[], model?: string | null): Promise<number[]> {
		const ids = await Promise.all(
			markers.map(async (content) => {
				try {
					const { tokens } = await apiPost<{ tokens: number[] }>(API_TOKENIZE, {
						content,
						...(model ? { model } : {})
					});

					return tokens.length === 1 ? tokens : [];
				} catch {
					return [];
				}
			})
		);

		return ids.flat();
	}
}
