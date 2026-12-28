/**
 * ConversationSyncService - Talks to the harness that keeps the conversations of every device.
 *
 * Three parts: the rows (`/harnais/commode`), numbered so a device asks for what came after the
 * last number it saw; the live link (`/harnais/direct`), over which a device shows the others what
 * the model writes; and the requests one device makes to another. No state: see
 * conversationSyncStore. A page served without the harness gets 404s, and keeps to itself.
 */

import { ApiError, apiFetch } from '#lib/utils/api-fetch.ts';
import { getAuthHeaders } from '#lib/utils/api-headers.ts';
import { keepLiveLink } from '#lib/utils/live-link.ts';
import { serverUrl } from '#lib/utils/server-config.ts';
import { parseSseJsonStream } from '#lib/utils/sse.ts';

const ROWS = '/harnais/commode';
const LIVE = '/harnais/direct';
/** The harness gives a sign of life every 10 seconds */
const SILENCE_MS = 25_000;
const RETRY_MS = 500;
const RETRY_MAX_MS = 5000;

/** c: conversation, g: group, m: message, r: setting */
export type SyncKind = 'c' | 'g' | 'm' | 'r';

export interface SyncLine {
	/** The number of the version this device started from */
	base?: number;
	/** Conversation of a message */
	c?: string;
	d?: Record<string, unknown>;
	g: SyncKind;
	i: string;
	rev?: number;
	/** Deleted */
	s?: boolean;
}

export interface LiveMessage {
	content: string;
	id: string;
	reasoningContent: string;
}

/** Where a piece of text goes, and the piece */
type Piece = [position: number, text: string];

export interface LivePieces {
	id: string;
	morceaux: { content?: Piece; reasoningContent?: Piece };
}

export type SyncEvent =
	| {
			genre: 'bonjour';
			identite: string;
			rev: number;
			travaux: {
				appareil: string;
				attend?: boolean;
				conversation: string;
				message?: LiveMessage;
			}[];
	  }
	| {
			conversation: string;
			genre: 'demande';
			/** Of a message, to take it with */
			numero?: string;
			quoi: 'arreter' | 'envoyer';
			texte?: string;
	  }
	| { conversation: string; genre: 'fini'; perdu?: boolean }
	| { attend: boolean; conversation: string; genre: 'travail'; message?: LivePieces }
	| { genre: 'la ?' }
	| { agent?: number; conversation?: string; genre: 'agents' }
	| { genre: 'bulle' }
	| { genre: 'personnages' }
	| { genre: 'rev'; rev: number };

const post = <T>(path: string, body: unknown, keepalive = false) =>
	apiFetch<T>(path, { body: JSON.stringify(body), keepalive, method: 'POST' });

export class ConversationSyncService {
	static ask(
		conversation: string,
		quoi: 'arreter' | 'envoyer',
		texte?: string
	): Promise<{ transmis: boolean }> {
		return post('/harnais/demande', { conversation, quoi, texte });
	}

	/** Whether this device is the one that wakes the model for this task; `jamais`: nobody does. */
	static claimWake(
		appareil: string,
		tache: string,
		jamais = false
	): Promise<{ a_toi: boolean; jamais?: boolean }> {
		return post('/harnais/reveil', { appareil, tache, ...(jamais && { jamais }) });
	}

	/** Follows what the other devices do, until `signal` ends it or there is no harness. */
	static follow(
		appareil: string,
		onEvent: (event: SyncEvent) => void,
		onOpening: () => void,
		signal: AbortSignal
	): Promise<void> {
		return keepLiveLink({
			open: async (linkSignal) => {
				onOpening();

				const response = await fetch(`${serverUrl(LIVE)}?${new URLSearchParams({ appareil })}`, {
					headers: { Accept: 'text/event-stream', ...getAuthHeaders() },
					signal: linkSignal
				});

				if (!response.ok) throw new ApiError(response.statusText, response.status);

				if (!response.headers.get('content-type')?.includes('text/event-stream'))
					throw new ApiError('no harness', 404);

				return response;
			},
			read: async (response, linkSignal) => {
				for await (const { data } of parseSseJsonStream<SyncEvent>(response, linkSignal)) {
					if (signal.aborted) return;

					onEvent(data);
				}
			},
			retryMaxMs: RETRY_MAX_MS,
			retryMs: RETRY_MS,
			shouldRetry: (error) => !(error instanceof ApiError && error.status === 404),
			signal,
			silenceMs: SILENCE_MS
		});
	}

	static pull(
		since: number
	): Promise<{ identite: string; lignes: SyncLine[]; rev: number; suite: boolean }> {
		return apiFetch(`${ROWS}?depuis=${since}`, { authOnly: true });
	}

	static push(
		appareil: string,
		lignes: SyncLine[],
		premiere: boolean
	): Promise<{ identite: string; lignes: SyncLine[]; rev: number }> {
		return post(ROWS, { appareil, lignes, premiere });
	}

	/** Takes a message another device sent: not to be done once it gave up waiting. */
	static take(numero: string): Promise<{ a_toi: boolean }> {
		return post('/harnais/prendre', { numero });
	}

	/** Tells the others what the model does here. */
	static tell(
		appareil: string,
		conversation: string,
		state: { attend?: boolean; fini?: boolean; message?: LivePieces; perdu?: boolean },
		keepalive = false
	): Promise<{ ailleurs?: boolean; recommencer?: boolean }> {
		return post(LIVE, { appareil, conversation, ...state }, keepalive);
	}
}
