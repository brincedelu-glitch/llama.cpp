import {
	characterGreetings,
	characterPrompt,
	emptyCard,
	normalizeCard,
	readPngCard
} from '#lib/utils/character-card.ts';
import { describe, expect, it } from 'vitest';

const chunk = (type: string, data: Uint8Array) => {
	const out = new Uint8Array(12 + data.length);

	new DataView(out.buffer).setUint32(0, data.length);
	out.set(new TextEncoder().encode(type), 4);
	out.set(data, 8);

	return out;
};
const text = (keyword: string, value: string) =>
	chunk('tEXt', new TextEncoder().encode(`${keyword}\0${value}`));
const base64 = (value: unknown) =>
	btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))));
const png = (...chunks: Uint8Array[]) =>
	new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunks.flatMap((c) => [...c])]);
const me = { description: 'Grand.', nom: 'Will' };

describe('character cards', () => {
	it('reads V3 before V2, with accents and emoji', () => {
		const bytes = png(
			text('chara', base64({ data: { name: 'Vieux' }, spec: 'chara_card_v2' })),
			text('ccv3', base64({ data: { name: 'Éloïse 🌙' }, spec: 'chara_card_v3' })),
			chunk('IEND', new Uint8Array())
		);

		expect(normalizeCard(readPngCard(bytes))?.data.name).toBe('Éloïse 🌙');
	});

	it('falls back to V2 when V3 is damaged, and finds nothing in a plain or cut PNG', () => {
		const v2 = text('Chara', base64({ data: { name: 'Vieux' } }));

		expect(normalizeCard(readPngCard(png(text('ccv3', '%%%'), v2)))?.data.name).toBe('Vieux');
		expect(readPngCard(png(chunk('IEND', new Uint8Array())))).toBeUndefined();
		expect(readPngCard(png(v2).subarray(0, 30))).toBeUndefined();
		expect(readPngCard(new Uint8Array([1, 2, 3]))).toBeUndefined();
	});

	it('takes a flat V1 card, keeps a lorebook, refuses the rest', () => {
		expect(normalizeCard({ description: 'd', name: 'A' })?.data).toMatchObject({
			alternate_greetings: [],
			description: 'd',
			first_mes: ''
		});
		expect(
			normalizeCard({ data: { character_book: { entries: [1] }, name: 'A' } })?.data.character_book
		).toEqual({ entries: [1] });
		expect(normalizeCard([])).toBeUndefined();
		expect(normalizeCard({ data: {} })).toBeUndefined();
	});

	it('writes the prompt and the greetings with the names in', () => {
		const card = normalizeCard({
			data: {
				alternate_greetings: ['Re, <USER>', ' '],
				description: '{{char}} aime $& et {{User}}.',
				first_mes: 'Salut {{user}} !',
				name: 'Iris',
				post_history_instructions: '{{original}}',
				system_prompt: 'Sois {{char}}. {{original}}'
			}
		})!;
		const prompt = characterPrompt(card, me);

		expect(prompt).toMatch(/^Sois Iris\.\n\n# Iris/);
		expect(prompt).toContain('# Iris\n\nIris aime $& et Will.');
		expect(prompt).toContain('# Will\n\nGrand.');
		expect(prompt).not.toContain('Consignes');
		expect(prompt).not.toMatch(/\{\{/);
		expect(characterPrompt(emptyCard('Iris'), { description: '', nom: 'Will' })).toBe('');
		expect(characterGreetings(card, me)).toEqual(['Salut Will !', 'Re, Will']);
	});
});
