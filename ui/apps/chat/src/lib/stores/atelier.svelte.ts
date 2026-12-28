/**
 * atelierStore - The workshop beside the chat: whether it is open, the state of the PC, and the
 * conversation's mission
 *
 * The PC and the mission come from the harness that serves the page (HarnessService). Served by
 * llama-server itself, the page has none, and the workshop goes without them.
 */

import {
	HarnessService,
	type MachineProgram,
	type MachineState,
	type Mission
} from '#lib/services/harness.service.ts';
import { ApiError } from '#lib/utils/api-fetch.ts';
import { browser } from '$app/env';

const MACHINE_POLL_MS = 3000;
const PROGRAMS_POLL_MS = 5000;
const OPEN_KEY = 'LlamaUi.atelierOpen';

function loadOpen(): boolean {
	try {
		return browser && localStorage.getItem(OPEN_KEY) === 'true';
	} catch {
		return false;
	}
}

class AtelierStore {
	/** The page on screen has a workshop. */
	isAvailable = $state(false);
	/** The phone's drawer, closed on every visit. */
	isDrawerOpen = $state(false);
	isMachineOpen = $state(false);
	isMissionOpen = $state(false);
	/** The panel beside the chat, remembered. */
	isOpen = $state(loadOpen());
	/** Null until the harness answers, and where there is none. */
	machine = $state.raw<MachineState | null>(null);
	/** The mission of the conversation on screen; null where there is no harness. */
	mission = $state.raw<Mission | null>(null);
	/** What runs on the PC, the most memory first; null until read. */
	programs = $state.raw<MachineProgram[] | null>(null);
	programsError = $state('');

	private hasHarness = true;
	private missionOf = '';

	/** The mission as the model reads it, for a compaction; empty when there is none. */
	async missionText(conversationId: string): Promise<string> {
		if (!this.hasHarness) return '';

		try {
			return (await HarnessService.mission(conversationId)).texte ?? '';
		} catch (error) {
			this.noticeAbsence(error);

			return '';
		}
	}

	async readMission(conversationId: string): Promise<void> {
		if (this.missionOf !== conversationId) this.mission = null;

		this.missionOf = conversationId;

		if (!conversationId || !this.hasHarness) return;

		try {
			const mission = await HarnessService.mission(conversationId);

			if (this.missionOf === conversationId && Array.isArray(mission?.liste))
				this.mission = mission;
		} catch (error) {
			this.noticeAbsence(error);
		}
	}

	async readPrograms(): Promise<void> {
		try {
			this.programs = await HarnessService.programs();
			this.programsError = '';
		} catch (error) {
			this.programsError = error instanceof Error ? error.message : String(error);
		}
	}

	async saveMission(
		conversationId: string,
		change: Parameters<typeof HarnessService.saveMission>[1]
	): Promise<void> {
		const mission = await HarnessService.saveMission(conversationId, change);

		if (this.missionOf === conversationId) this.mission = mission;
	}

	toggle(): void {
		this.isOpen = !this.isOpen;

		try {
			localStorage.setItem(OPEN_KEY, String(this.isOpen));
		} catch {
			// private mode: closed again next time
		}
	}

	/** Reads the PC's state while the workshop shows; give the return value to an `$effect`. */
	watchMachine(): () => void {
		return this.repeat(MACHINE_POLL_MS, async () => {
			try {
				const state = await HarnessService.machine();

				if (Array.isArray(state?.cartes)) this.machine = state;
				else this.hasHarness = false;
			} catch (error) {
				this.machine = null;
				this.noticeAbsence(error);
			}
		});
	}

	/** The same for the programs, while their dialog is open. */
	watchPrograms(): () => void {
		return this.repeat(PROGRAMS_POLL_MS, () => this.readPrograms());
	}

	private noticeAbsence(error: unknown): void {
		if (error instanceof ApiError && error.status === 404) this.hasHarness = false;
	}

	private repeat(ms: number, read: () => Promise<void>): () => void {
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const turn = async () => {
			if (!document.hidden && this.hasHarness) await read();

			if (!stopped && this.hasHarness) timer = setTimeout(turn, ms);
		};

		void turn();

		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}
}

export const atelierStore = new AtelierStore();
