/** A character card, V3. What the interface does not use, a lorebook for one, is kept as it came. */
export interface CharacterCard {
	data: CharacterCardData;
	spec: 'chara_card_v3';
	spec_version: string;
	[other: string]: unknown;
}

export interface CharacterCardData {
	alternate_greetings: string[];
	creator_notes: string;
	description: string;
	first_mes: string;
	mes_example: string;
	name: string;
	nickname?: string;
	personality: string;
	post_history_instructions: string;
	scenario: string;
	system_prompt: string;
	[other: string]: unknown;
}

/** A character in the list: its card is read apart. */
export interface Character {
	/** A small square picture, as a data URL; empty for none */
	avatar: string;
	cree: number;
	id: string;
	/** The picture it came with is kept, in full size */
	image: boolean;
	modifie: number;
	nom: string;
	/** The tools of the PC are on in its conversations */
	outils: boolean;
	tags: string[];
	/** Goes up when the card's text changes */
	version: number;
}

/** Who the characters talk to. */
export interface CharacterUser {
	description: string;
	nom: string;
}
