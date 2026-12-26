/**
 * CharactersService - The characters the harness keeps, next to the conversations. No state; a
 * page served without the harness gets 404s.
 */

import type { Character, CharacterCard, CharacterUser } from '#lib/types/characters.js';
import { ApiError, apiFetch } from '#lib/utils/api-fetch.ts';
import { getAuthHeaders } from '#lib/utils/api-headers.ts';
import { serverUrl } from '#lib/utils/server-config.ts';

const ONE = '/harnais/personnage';
const ALL = '/harnais/personnages';
const path = (id: string) => `${ONE}?id=${encodeURIComponent(id)}`;

export interface CharacterChange {
	avatar?: string;
	carte?: CharacterCard;
	/** The full picture, in base64 */
	image?: string;
	outils?: boolean;
}

export type FullCharacter = Character & { carte: CharacterCard };

export class CharactersService {
	static list(): Promise<{ liste: Character[]; moi: CharacterUser }> {
		return apiFetch(ALL, { authOnly: true });
	}

	/** The picture it came with. */
	static async picture(id: string): Promise<Blob> {
		const response = await fetch(serverUrl(`${ONE}/image?id=${encodeURIComponent(id)}`), {
			headers: getAuthHeaders()
		});

		if (!response.ok) throw new ApiError(response.statusText, response.status);

		return response.blob();
	}

	static read(id: string): Promise<FullCharacter> {
		return apiFetch(path(id), { authOnly: true });
	}

	static async remove(id: string): Promise<void> {
		await apiFetch(path(id), { authOnly: true, method: 'DELETE' });
	}

	/** A new character without an id. */
	static save(id: string | undefined, change: CharacterChange): Promise<FullCharacter> {
		return apiFetch(id ? path(id) : ONE, { body: JSON.stringify(change), method: 'POST' });
	}

	static saveUser(user: CharacterUser): Promise<CharacterUser> {
		return apiFetch(`${ALL}/moi`, { body: JSON.stringify(user), method: 'POST' });
	}
}
