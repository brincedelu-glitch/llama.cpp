/**
 * charactersStore - The characters, their panel beside the chat, and the conversations with them
 *
 * The harness keeps the cards; this holds the list, reads it again when another device changed
 * it, and starts conversations. A conversation carries its character's id and name on its own
 * row, and the system prompt it started with: a card changed later leaves it as it is.
 */

import { atelierStore } from './atelier.svelte';
import { conversationsStore } from './conversations/index.svelte';
import { MessageRole, MessageType } from '#lib/enums/index.ts';
import {
	type CharacterChange,
	CharactersService,
	type FullCharacter
} from '#lib/services/characters.service.ts';
import { DatabaseService } from '#lib/services/database.service.ts';
import { RouterService } from '#lib/services/router.service.ts';
import type { Character, CharacterUser } from '#lib/types/characters.js';
import type { DatabaseConversation } from '#lib/types/index.ts';
import { ApiError } from '#lib/utils/api-fetch.ts';
import {
	characterGreetings,
	characterPrompt,
	emptyCard,
	normalizeCard,
	readPngCard
} from '#lib/utils/character-card.ts';
import { characterRules } from '#lib/utils/character-rules.ts';
import { goto } from '#lib/utils/navigation.ts';
import { squarePicture } from '#lib/utils/square-picture.ts';
import { browser } from '$app/env';

const OPEN_KEY = 'LlamaUi.charactersOpen';
const NEW_CONVERSATION_NAME = 'Nouvelle conversation';

function loadOpen(): boolean {
	try {
		return browser && localStorage.getItem(OPEN_KEY) === 'true';
	} catch {
		return false;
	}
}

async function toBase64(file: Blob): Promise<string> {
	const url = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader();

		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});

	return url.slice(url.indexOf(',') + 1);
}

class CharactersStore {
	/** The active conversation keeps an older text than its character's card has now. */
	activeIsOutdated = $derived.by(() => {
		const conversation = conversationsStore.activeConversation;
		const character = this.get(conversation?.characterId);

		return !!character && (conversation?.characterVersion ?? 0) < character.version;
	});
	/** The harness that serves the page keeps characters. */
	available = $state(false);
	/** The one whose card is open: an id, 'new', or null */
	editing = $state<string | null>(null);
	/** The one whose conversations show in the panel */
	expanded = $state<string | null>(null);
	/** The phone's drawer, closed on every visit. */
	isDrawerOpen = $state(false);
	/** The panel beside the chat, remembered. */
	isOpen = $state(loadOpen());
	list = $state.raw<Character[]>([]);

	user = $state.raw<CharacterUser>({ description: '', nom: '' });
	private byId = $derived(new Map(this.list.map((character) => [character.id, character])));
	private conversationsById = $derived.by(() => {
		const found = new Map<string, DatabaseConversation[]>();

		for (const conversation of conversationsStore.conversations) {
			const { characterId } = conversation;

			if (!characterId) continue;

			if (!found.has(characterId)) found.set(characterId, []);

			found.get(characterId)!.push(conversation);
		}

		for (const some of found.values()) some.sort((a, b) => b.lastModified - a.lastModified);

		return found;
	});
	private pictures = new Map<string, string>();

	private storyIds = $derived(
		new Set(conversationsStore.conversations.filter((c) => c.characterId).map((c) => c.id))
	);

	constructor() {
		characterRules.allowsTools = (id) => this.get(id)?.outils === true;
		characterRules.isStory = (id) =>
			this.storyIds.has(id) ||
			(conversationsStore.activeConversation?.id === id &&
				!!conversationsStore.activeConversation.characterId);
	}

	/** Its conversations, the latest first. */
	conversationsOf(id: string): DatabaseConversation[] {
		return this.conversationsById.get(id) ?? [];
	}

	get(id: string | undefined): Character | undefined {
		return id ? this.byId.get(id) : undefined;
	}

	/**
	 * Takes a card in: a PNG that hides one, a JSON file, or any picture, which starts an empty card.
	 */
	async importFile(file: File): Promise<Character> {
		const isPicture = file.type.startsWith('image/');

		let card;

		if (isPicture) {
			card = normalizeCard(readPngCard(new Uint8Array(await file.arrayBuffer())));
			card ??= emptyCard(file.name.replace(/\.[^.]+$/, ''));
		} else {
			try {
				card = normalizeCard(JSON.parse(await file.text()));
			} catch {
				// said below
			}
		}

		if (!card?.data.name) throw new Error(`« ${file.name} » ne contient pas de personnage.`);

		const saved = await CharactersService.save(undefined, {
			carte: card,
			...(isPicture && { avatar: await squarePicture(file), image: await toBase64(file) })
		});

		await this.load();

		return saved;
	}

	async load(): Promise<void> {
		try {
			const { liste, moi } = await CharactersService.list();

			if (!Array.isArray(liste)) return;

			this.list = liste.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
			this.user = moi;
			this.available = true;
		} catch (error) {
			if (error instanceof ApiError && error.status === 404) this.available = false;
			else console.warn('Characters could not be read:', error);
		}
	}

	/** The picture it came with, as an object URL; its small one when there is no other. */
	async picture(id: string): Promise<string> {
		const character = this.get(id);

		if (!character?.image) return character?.avatar ?? '';

		const key = `${id}:${character.modifie}`;

		if (!this.pictures.has(key)) {
			this.pictures.set(key, URL.createObjectURL(await CharactersService.picture(id)));

			// the picture an older version had
			for (const [other, url] of this.pictures) {
				if (other === key || !other.startsWith(`${id}:`)) continue;

				URL.revokeObjectURL(url);
				this.pictures.delete(other);
			}
		}

		return this.pictures.get(key)!;
	}

	/** Its conversations stay unless asked otherwise. */
	async remove(id: string, withConversations: boolean): Promise<void> {
		const conversations = this.conversationsOf(id).map((conversation) => conversation.id);

		await CharactersService.remove(id);

		if (this.expanded === id) this.expanded = null;

		if (withConversations && conversations.length > 0)
			await conversationsStore.bulkDeleteConversations(conversations);

		await this.load();
	}

	async save(id: string | undefined, change: CharacterChange, picture?: File): Promise<FullCharacter> {
		const saved = await CharactersService.save(id, {
			...change,
			...(picture && { avatar: await squarePicture(picture), image: await toBase64(picture) })
		});

		await this.load();

		return saved;
	}

	async saveUser(user: CharacterUser): Promise<void> {
		this.user = await CharactersService.saveUser(user);
	}

	setOpen(open: boolean): void {
		this.isOpen = open;

		// one panel at a time
		if (open && atelierStore.isOpen) atelierStore.toggle();

		try {
			localStorage.setItem(OPEN_KEY, String(open));
		} catch {
			// private mode: closed again next time
		}
	}

	/** Opens a new conversation: its system prompt, and its first messages side by side. */
	async startConversation(id: string): Promise<void> {
		const { carte, nom, version } = await CharactersService.read(id);
		const conversation = await DatabaseService.createConversation(NEW_CONVERSATION_NAME, {
			characterId: id,
			characterName: nom,
			characterVersion: version,
			reasoningEffort: conversationsStore.preferences.pendingReasoningEffort,
			...conversationsStore.preferences.getToolPolicySnapshot()
		});
		const rootId = await DatabaseService.createRootMessage(conversation.id);
		const prompt = characterPrompt(carte, this.user);
		const startId = prompt
			? (await DatabaseService.createSystemMessage(conversation.id, prompt, rootId)).id
			: rootId;

		let first = startId;

		for (const [n, content] of characterGreetings(carte, this.user).entries()) {
			const message = await DatabaseService.createMessageBranch(
				{
					children: [],
					content,
					convId: conversation.id,
					role: MessageRole.ASSISTANT,
					timestamp: Date.now() + n,
					toolCalls: '',
					type: MessageType.TEXT
				},
				startId
			);

			if (n === 0) first = message.id;
		}

		await DatabaseService.updateCurrentNode(conversation.id, first);
		conversationsStore.conversations = [
			{ ...conversation, currNode: first },
			...conversationsStore.conversations
		];
		this.expanded = id;
		await goto(RouterService.chat(conversation.id));
	}

	/** Gives the active conversation the text its character's card has now. */
	async updateActiveConversation(): Promise<void> {
		const conversation = conversationsStore.activeConversation;

		if (!conversation?.characterId) return;

		const { carte, nom, version } = await CharactersService.read(conversation.characterId);
		const system = conversationsStore.activeMessages.find((m) => m.role === MessageRole.SYSTEM);
		const content = characterPrompt(carte, this.user);
		const change = { characterName: nom, characterVersion: version };

		if (!system && content)
			throw new Error('Cette conversation a commencé sans system prompt : ouvres-en une nouvelle.');

		if (system) {
			await DatabaseService.updateMessage(system.id, { content });
			conversationsStore.updateMessageAtIndex(conversationsStore.findMessageIndex(system.id), {
				content
			});
		}

		await DatabaseService.updateConversation(conversation.id, change);
		conversationsStore.applyConversationUpdate(conversation.id, change);
	}
}

export const charactersStore = new CharactersStore();
