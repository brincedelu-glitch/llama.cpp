/**
 * Character cards: the JSON hidden in a PNG's text chunks (`ccv3`, or `chara` for V2), or a JSON
 * file of its own, brought to one shape; and what the model reads of them.
 */

import type { CharacterCard, CharacterCardData, CharacterUser } from '#lib/types/characters.js';

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const TEXT_FIELDS = [
	'creator_notes',
	'description',
	'first_mes',
	'mes_example',
	'name',
	'personality',
	'post_history_instructions',
	'scenario',
	'system_prompt'
] as const;

export const DEFAULT_USER_NAME = 'Utilisateur';

export function emptyCard(name = ''): CharacterCard {
	return normalizeCard({ data: { name } })!;
}

/** The JSON a PNG hides, undefined when it hides none. */
export function readPngCard(bytes: Uint8Array): unknown {
	if (!PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) return undefined;

	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const latin1 = new TextDecoder('latin1');
	const found = new Map<string, string>();

	for (let at = PNG_SIGNATURE.length; at + 12 <= bytes.length; ) {
		const length = view.getUint32(at);
		const type = latin1.decode(bytes.subarray(at + 4, at + 8));
		const end = at + 8 + length;

		if (type === 'IEND' || end > bytes.length) break;

		if (type === 'tEXt') {
			const chunk = bytes.subarray(at + 8, end);
			const split = chunk.indexOf(0);

			if (split > 0)
				found.set(
					latin1.decode(chunk.subarray(0, split)).toLowerCase(),
					latin1.decode(chunk.subarray(split + 1))
				);
		}

		at = end + 4;
	}

	for (const keyword of ['ccv3', 'chara']) {
		const text = found.get(keyword);

		if (!text) continue;

		try {
			const raw = Uint8Array.from(atob(text.trim()), (char) => char.charCodeAt(0));

			return JSON.parse(new TextDecoder().decode(raw));
		} catch {
			// a damaged V3 card may still have its V2 twin
		}
	}

	return undefined;
}

/** V1 ( flat ), V2 and V3 in one shape; undefined for what is no card. */
export function normalizeCard(raw: unknown): CharacterCard | undefined {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;

	const outer = raw as Record<string, unknown>;
	const isWrapped = typeof outer.data === 'object' && outer.data !== null;
	const source = (isWrapped ? outer.data : outer) as Record<string, unknown>;

	if (typeof source.name !== 'string') return undefined;

	const data = { ...source } as CharacterCardData;

	for (const field of TEXT_FIELDS) data[field] = typeof source[field] === 'string' ? (source[field] as string) : '';

	data.name = data.name.trim();
	data.alternate_greetings = Array.isArray(source.alternate_greetings)
		? source.alternate_greetings.filter((text): text is string => typeof text === 'string')
		: [];

	return { ...(isWrapped ? outer : {}), data, spec: 'chara_card_v3', spec_version: '3.0' };
}

/** The names in place of `{{char}}` and `{{user}}`, the way every card writes them. */
export function fillNames(text: string, card: CharacterCard, user: CharacterUser): string {
	const char = card.data.nickname?.trim() || card.data.name;
	const name = user.nom.trim() || DEFAULT_USER_NAME;

	return text
		.replace(/\r\n/g, '\n')
		.replace(/\{\{\s*\/\/[^}]*\}\}/g, '')
		.replace(/\{\{char\}\}|<BOT>|<CHAR>/gi, () => char)
		.replace(/\{\{user\}\}|<USER>/gi, () => name)
		.trim();
}

/** The system prompt a conversation with this character starts with: the card and nothing of ours, so an empty card gives none. */
export function characterPrompt(card: CharacterCard, user: CharacterUser): string {
	const { data } = card;
	const parts: [title: string, text: string][] = [
		['', data.system_prompt.replace(/\{\{original\}\}/gi, '')],
		['# {{char}}', data.description],
		['## Personnalité', data.personality],
		['## Scénario', data.scenario],
		['# {{user}}', user.description],
		['## Exemples de dialogue', data.mes_example.replace(/<START>/gi, '---')],
		['## Consignes', data.post_history_instructions.replace(/\{\{original\}\}/gi, '')]
	];

	return fillNames(
		parts
			.filter(([, text]) => text.trim())
			.map(([title, text]) => (title ? `${title}\n\n${text.trim()}` : text.trim()))
			.join('\n\n'),
		card,
		user
	);
}

/** The first message, then the other ones it may start with. */
export function characterGreetings(card: CharacterCard, user: CharacterUser): string[] {
	return [card.data.first_mes, ...card.data.alternate_greetings]
		.map((text) => fillNames(text, card, user))
		.filter(Boolean);
}
