/**
 * agentsStore - The agents the model sent to work in this conversation
 *
 * An agent is another run of the model with a memory of its own: it reads, searches and reports
 * back. The harness runs them and keeps their conversations; the page shows them in the workshop,
 * lets the user write to one or stop it, and sets how many the model may have at once.
 */

import {
	type Agent,
	type AgentDetail,
	type AgentsState,
	HarnessService
} from '#lib/services/harness.service.ts';
import { toolsStore } from '#lib/stores/tools.svelte.ts';
import { ApiError } from '#lib/utils/api-fetch.ts';

const RETRY_MS = 4000;

export const isAgentBusy = ({ etat }: Pick<Agent, 'etat'>) =>
	etat === 'attend' || etat === 'travaille';

class AgentsStore {
	agents = $state.raw<Agent[]>([]);
	/** The one on screen in place of the workshop. */
	opened = $state.raw<AgentDetail | null>(null);
	/** Null until the harness answers, and where there is none. */
	state = $state.raw<AgentsState | null>(null);

	private absent = false;
	private conversation = '';
	private reading = false;
	private stale = false;
	private shared = '';

	get busy(): Agent[] {
		return this.agents.filter(isAgentBusy);
	}

	/** The harness says that something changed. */
	changed({ conversation }: { conversation?: string }): void {
		if (!conversation || conversation === this.conversation) void this.read();
	}

	close(): void {
		this.opened = null;
	}

	/** Forgets those that have ended. */
	async empty(): Promise<void> {
		await HarnessService.emptyAgents(this.conversation);
		await this.read();
	}

	follow(conversation: string): void {
		if (conversation !== this.conversation) {
			this.conversation = conversation;
			this.agents = [];
			this.opened = null;
		}

		void this.read();
	}

	/** Whether a background task of the conversation is one of them. */
	isAgent(taskId: number): boolean {
		return this.agents.some(({ taches }) => taches.includes(taskId));
	}

	async open(id: number): Promise<void> {
		this.opened = await HarnessService.agent(this.conversation, id);
	}

	async setMax(max: number): Promise<void> {
		this.state = { ...(await HarnessService.setAgents({ max })) };
		// the model's tools gain or lose one
		await toolsStore.fetchServerTools();
	}

	/** The search servers of this device, for the agents too. A device without any says nothing. */
	shareSearch(serveurs: string[]): void {
		const said = JSON.stringify(serveurs);

		if (serveurs.length === 0 || said === this.shared || this.absent) return;

		this.shared = said;
		void HarnessService.setAgents({ serveurs }).catch((error) => {
			if (error instanceof ApiError && error.status === 404) this.absent = true;
			else this.shared = '';
		});
	}

	async stop(id: number): Promise<void> {
		await HarnessService.tellAgent(this.conversation, id, { arreter: true });
		await this.read();
	}

	async write(id: number, texte: string): Promise<void> {
		const detail = await HarnessService.tellAgent(this.conversation, id, { texte });

		if (this.opened?.id === id) this.opened = detail;
	}

	private async read(): Promise<void> {
		if (!this.conversation || this.absent) return;

		if (this.reading) {
			this.stale = true;

			return;
		}

		this.reading = true;

		const conversation = this.conversation;

		try {
			const { agents, ...state } = await HarnessService.agents(conversation);
			const id = this.opened?.id;
			const detail = id === undefined ? null : await HarnessService.agent(conversation, id);

			if (conversation === this.conversation && Array.isArray(agents)) {
				this.state = state;
				this.agents = agents;

				// closed, or another one opened, while this was read
				if (detail && this.opened?.id === detail.id) this.opened = detail;
			}
		} catch (error) {
			if (error instanceof ApiError && error.status === 404) this.absent = true;
			// the network went away: what was read stays on screen
			else if (!this.stale) setTimeout(() => void this.read(), RETRY_MS);
		} finally {
			this.reading = false;
		}

		if (this.stale) {
			this.stale = false;
			void this.read();
		}
	}
}

export const agentsStore = new AgentsStore();
