/**
 * HarnessService - What the harness that serves the page adds to llama-server's API: the PC's
 * state, its programs, and a conversation's mission. No state; the page may well have no harness.
 */

import { ApiError, apiFetch } from '#lib/utils/api-fetch.ts';
import { getAuthHeaders } from '#lib/utils/api-headers.ts';
import { serverUrl } from '#lib/utils/server-config.ts';

export interface MachineCard {
	charge: number | null;
	memoire: number | null;
	memoireTotale: number | null;
	mhz: number | null;
	mhzMemoire: number | null;
	nom: string;
	numero: number;
	temperature: number | null;
	ventilateur: number | null;
	watts: number | null;
	wattsMax: number | null;
}

export interface MachineState {
	cartes: MachineCard[];
	disques: { chemin: string; libre: number; total: number }[];
	erreur?: string;
	memoire: { totale: number; utilisee: number };
	processeur: { charge: number | null; nom: string };
}

export interface MachineProgram {
	charge: number | null;
	/** MiB */
	memoire: number;
	nom: string;
	processus: { debut: string; pid: number }[];
	/** Windows or the harness needs it: it can't be closed from here. */
	protege: boolean;
	role: string;
	titres: string[];
	/** MiB of video memory, by card number */
	video: Record<string, number>;
}

/** Where the model's tools work: its own Linux, the PC, or nowhere. */
export type Place = 'bulle' | 'eteint' | 'pc';

export interface PlaceState {
	/** The folder shared with the model's Linux, as Windows names it. */
	atelier: string;
	/** Why its Linux does not open; empty when it does. */
	erreur: string;
	/** When the PC closes by itself, in ms; null when it does not. */
	fin: number | null;
	mode: Place;
	reveillee: boolean;
}

export interface MissionPoint {
	fait: boolean;
	note?: string;
	numero: number;
	texte: string;
}

export interface Mission {
	carnet: string;
	liste: MissionPoint[];
	mission: string;
	/** All of it as the model reads it; empty when there is nothing. */
	texte: string;
}

/** Another run of the model, given one mission: it reads and searches, and reports back. */
export interface Agent {
	compteOutils: number;
	debut: number;
	etat: 'arrete' | 'attend' | 'fini' | 'rate' | 'travaille';
	/** What it is doing, as its tool and what it acts on; empty once it has ended. */
	fait: string;
	fin: number | null;
	id: number;
	/** What its memory holds, and how much it may, in tokens. */
	jetons: number;
	jetonsMax: number;
	mission: string;
	nom: string;
	/** What went wrong; empty when nothing did. */
	souci: string;
	/** The background tasks it ran as, one for each mission. */
	taches: number[];
	/** Tokens a second, of what it writes or last wrote; 0 before that. */
	vitesse: number;
}

export interface AgentMessage {
	content: string;
	/** Who wrote a user message: the model that sent it, the user, or the harness. */
	qui?: 'gemma' | 'maison' | 'william';
	reasoning_content?: string;
	role: 'assistant' | 'tool' | 'user';
	t: number;
	tool_call_id?: string;
	tool_calls?: { function: { arguments: string; name: string }; id: string }[];
}

export interface AgentDetail extends Agent {
	/** What it is writing right now. */
	enCours: { contenu: string; pensee: string } | null;
	messages: AgentMessage[];
	rapport: string;
}

export interface AgentsState {
	/** How many the user allows at once; 0, the model does not know of them. */
	max: number;
	/** How many conversations the engine holds at once. */
	places: number;
	/** How many search servers they can reach. */
	recherche: number;
}

export interface WorkshopFile {
	chemin: string;
	nom: string;
	octets: number;
	pc: string;
}

const missionPath = (conversationId: string) =>
	`/harnais/mission?conversation=${encodeURIComponent(conversationId)}`;

const agentPath = (conversationId: string, id: number) =>
	`/harnais/agent?conversation=${encodeURIComponent(conversationId)}&id=${id}`;

export class HarnessService {
	static agent(conversationId: string, id: number): Promise<AgentDetail> {
		return apiFetch<AgentDetail>(agentPath(conversationId, id), { authOnly: true });
	}

	static agents(conversationId: string): Promise<AgentsState & { agents: Agent[] }> {
		return apiFetch(`/harnais/agents?conversation=${encodeURIComponent(conversationId)}`, {
			authOnly: true
		});
	}

	/** Forgets the agents that have ended, with their conversations. */
	static emptyAgents(conversationId: string): Promise<AgentsState & { agents: Agent[] }> {
		return apiFetch(`/harnais/agents?conversation=${encodeURIComponent(conversationId)}`, {
			body: JSON.stringify({ vider: true }),
			method: 'POST'
		});
	}

	static setAgents(change: { max?: number; serveurs?: string[] }): Promise<AgentsState> {
		return apiFetch<AgentsState>('/harnais/agents', {
			body: JSON.stringify(change),
			method: 'POST'
		});
	}

	/** Writes to an agent, or stops it. */
	static tellAgent(
		conversationId: string,
		id: number,
		what: { arreter: true } | { texte: string }
	): Promise<AgentDetail> {
		return apiFetch<AgentDetail>(agentPath(conversationId, id), {
			body: JSON.stringify(what),
			method: 'POST'
		});
	}

	static closeProgram(
		{ nom, processus }: MachineProgram,
		forcer: boolean
	): Promise<{ insister?: boolean; message: string }> {
		return apiFetch('/harnais/fermer', {
			body: JSON.stringify({ forcer, nom, processus }),
			method: 'POST'
		});
	}

	static machine(): Promise<MachineState> {
		return apiFetch<MachineState>('/harnais/etat', { authOnly: true });
	}

	static mission(conversationId: string): Promise<Mission> {
		return apiFetch<Mission>(missionPath(conversationId), { authOnly: true });
	}

	static place(signal?: AbortSignal): Promise<PlaceState> {
		return apiFetch<PlaceState>('/harnais/bulle', { authOnly: true, signal });
	}

	static programs(): Promise<MachineProgram[]> {
		return apiFetch<MachineProgram[]>('/harnais/applications', { authOnly: true });
	}

	/** Puts a file in the folder the model works in, whatever its type. The harness never opens it. */
	static putInWorkshop(file: File, onProgress?: (part: number) => void): Promise<WorkshopFile> {
		// fetch does not tell how much of a body has left
		return new Promise((resolve, reject) => {
			const request = new XMLHttpRequest();

			request.open('POST', serverUrl(`/harnais/depot?nom=${encodeURIComponent(file.name)}`));

			for (const [name, value] of Object.entries(getAuthHeaders()))
				request.setRequestHeader(name, value);

			request.setRequestHeader('Content-Type', 'application/octet-stream');
			request.upload.onprogress = ({ loaded, total }) => total && onProgress?.(loaded / total);
			request.onerror = () => reject(new Error('la liaison avec la maison est coupée'));
			request.onload = () => {
				let said;

				try {
					said = JSON.parse(request.responseText);
				} catch {
					// no answer of the harness's own
				}

				if (request.status === 200 && said?.chemin) resolve(said);
				else reject(new ApiError(said?.error?.message ?? request.statusText, request.status));
			};
			request.send(file);
		});
	}

	static saveMission(
		conversationId: string,
		change: {
			fait?: boolean;
			mission?: string;
			numero?: number;
			/** Emptied before the rest is written; the harness keeps the old ones aside. */
			vider?: ('carnet' | 'liste' | 'mission')[];
		}
	): Promise<Mission> {
		return apiFetch<Mission>(missionPath(conversationId), {
			body: JSON.stringify(change),
			method: 'POST'
		});
	}

	/** A file the model sent in a conversation. */
	static async sentFile(conversationId: string, id: string): Promise<Blob> {
		const response = await fetch(
			serverUrl(
				`/harnais/envoi?conversation=${encodeURIComponent(conversationId)}&id=${encodeURIComponent(id)}`
			),
			{ headers: getAuthHeaders() }
		);

		if (!response.ok) {
			const said = await response.json().catch(() => null);

			throw new ApiError(said?.error?.message ?? response.statusText, response.status);
		}

		return response.blob();
	}

	/** A link a phone's own downloader follows without the key: one file, for a few minutes. */
	static async sentFileLink(conversationId: string, id: string): Promise<string> {
		const { lien } = await apiFetch<{ lien: string }>(
			`/harnais/envoi/billet?conversation=${encodeURIComponent(conversationId)}&id=${encodeURIComponent(id)}`,
			{ method: 'POST' }
		);

		return serverUrl(lien);
	}

	static setPlace(mode: Place, minutes: number | null): Promise<PlaceState> {
		return apiFetch<PlaceState>('/harnais/bulle', {
			body: JSON.stringify({ minutes, mode }),
			method: 'POST'
		});
	}
}
