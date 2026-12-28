/**
 * taskWakeStore - Wakes the model when a command it left in the background ends
 *
 * llama-server tells the page that a task of the conversation ended (backgroundTasksStore reads
 * that). Once the model is idle, a message with the task's result goes out in the user's place and
 * the model goes on from there. It also calls the user back when a reply ends, or waits for a
 * permission, while the page is out of sight. All of it needs the page open somewhere.
 */

import { backgroundTasksStore } from './background-tasks.svelte';
import { SETTINGS_KEYS } from '#lib/constants/index.ts';
import { BackgroundTaskStatus } from '#lib/enums/index.ts';
import { BackgroundTasksService } from '#lib/services/background-tasks.service.ts';
import { agenticStore } from '#lib/stores/agentic/index.svelte.ts';
import { attentionStore } from '#lib/stores/attention.svelte.ts';
import { chatStore } from '#lib/stores/chat/index.svelte.ts';
import { conversationSyncStore } from '#lib/stores/conversation-sync.svelte.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import type { BackgroundTask } from '#lib/types/index.ts';
import { sleep } from '#lib/utils/sleep.ts';
import {
	formatTaskWake,
	knowsTaskEnded,
	TASK_WAKE_OUTPUT_CHARS,
	wakesInARow
} from '#lib/utils/task-wake.ts';
import { toast } from 'svelte-sonner';

const TEXT = {
	done: 'The reply is ready',
	limit: 'A background task ended',
	limitMore: 'The model was woken many times in a row, so it now waits for a message from you.',
	permission: 'A tool waits for your permission'
};

/** A reply split by a steering message ends and starts again at once: that is no end. */
const SETTLE_MS = 500;

/** Then the message of the device that woke it has come, or else it did not */
const CLAIMED_ELSEWHERE_MS = 3000;

/** A task the model never wants to hear about: see `notify` of exec_shell_command. */
const NOTIFY_NEVER = 'none';

interface EndedTask {
	conversationId: string;
	/** Unknown for a task that ended while the page was away */
	endedAt: number | null;
	task: BackgroundTask;
}

/** llama-server counts from 1 again when it restarts: the start tells two tasks apart. */
const wakeKey = (task: BackgroundTask) => `${task.id}-${task.started_at}`;

class TaskWakeStore {
	/** Goes up as the model is woken: the chat screen brings the reader to the new messages. */
	wakes = $state(0);

	private queue = $state.raw<EndedTask[]>([]);
	private sending = $state(false);
	// the task could not be told now: it stays in the queue
	private retry = false;
	private started = false;
	// tasks the user cut short with Stop, as `wakeKey` names them
	private refused = new Set<string>();
	// the conversation whose current reply a wake asked for
	private woken = '';

	start(): void {
		if (this.started) return;

		this.started = true;
		backgroundTasksStore.onEnded = (conversationId, task, live) =>
			this.ended(conversationId, task, live);
		chatStore.onStop = (conversationId) => this.stopped(conversationId);

		$effect.root(() => {
			$effect(() => {
				const id = conversationsStore.activeConversation?.id;
				const next = this.queue.find((entry) => entry.conversationId === id);

				if (!id || !next || this.sending || this.isBusy(id)) return;

				// outside the effect, so what it writes runs this effect again
				queueMicrotask(() => void this.wake(next));
			});

			let last = { busy: false, id: '' };

			$effect(() => {
				const id = conversationsStore.activeConversation?.id ?? '';
				const busy = id !== '' && this.isBusy(id);
				const ended = last.id === id && last.busy && !busy;

				last = { busy, id };

				if (ended) setTimeout(() => this.replyEnded(id), SETTLE_MS);
			});

			$effect(() => {
				const id = conversationsStore.activeConversation?.id;

				if (id && agenticStore.getPendingPermissionRequest(id) && document.hidden)
					attentionStore.call(TEXT.permission);
			});
		});
	}

	private isBusy(id: string): boolean {
		return chatStore.isChatLoadingInternal(id) || agenticStore.isRunning(id);
	}

	private replyEnded(id: string): void {
		if (this.isBusy(id) || this.queue.some((entry) => entry.conversationId === id)) return;

		const woken = this.woken === id;

		this.woken = '';

		if (woken || document.hidden) attentionStore.call(TEXT.done);
	}

	private ended(conversationId: string, task: BackgroundTask, live: boolean): void {
		if (settingsStore.config[SETTINGS_KEYS.TASK_WAKE] === false) return;

		// a task that was stopped ended because someone asked
		if (task.status !== BackgroundTaskStatus.EXITED || task.notify === NOTIFY_NEVER) return;

		if (this.queue.some((entry) => entry.task.id === task.id)) return;

		if (this.refused.has(wakeKey(task))) return;

		this.queue = [...this.queue, { conversationId, endedAt: live ? Date.now() : null, task }];
	}

	/** Stop means stop: the tasks waiting their turn do not start the model again. */
	private stopped(conversationId: string): void {
		for (const { task } of this.queue.filter((entry) => entry.conversationId === conversationId)) {
			this.refused.add(wakeKey(task));
			conversationSyncStore.refuseWake(wakeKey(task));
		}

		this.queue = this.queue.filter((entry) => entry.conversationId !== conversationId);
	}

	private async wake({ conversationId, endedAt, task }: EndedTask): Promise<void> {
		if (this.sending) return;

		this.sending = true;

		try {
			// with the conversation open on several devices, one of them wakes the model
			const claim = await conversationSyncStore.claimWake(wakeKey(task));

			if (claim === 'never') return;

			if (claim !== 'mine') {
				if (claim === 'other') this.woken = conversationId;

				this.retry = true;
				await sleep(CLAIMED_ELSEWHERE_MS);

				return;
			}

			// what the model already knows is read once it is idle: it may have asked meanwhile
			if (knowsTaskEnded(conversationsStore.activeMessages, task)) return;

			const limit = Number(settingsStore.config[SETTINGS_KEYS.TASK_WAKE_MAX]);

			if (limit > 0 && wakesInARow(conversationsStore.activeMessages) >= limit) {
				toast.info(TEXT.limit, { description: TEXT.limitMore, duration: Infinity });
				attentionStore.call(TEXT.limit);

				return;
			}

			const from = Math.max(0, (task.offset ?? 0) - TASK_WAKE_OUTPUT_CHARS);
			const output = await BackgroundTasksService.output(conversationId, task.id, from).then(
				(read) => read.output,
				() => ''
			);

			// the user left the conversation or wrote first: later, from the queue
			if (
				conversationsStore.activeConversation?.id !== conversationId ||
				this.isBusy(conversationId)
			) {
				this.retry = true;

				return;
			}

			if (this.refused.has(wakeKey(task))) return;

			this.woken = conversationId;
			this.wakes++;

			const seconds = endedAt === null ? null : endedAt / 1000 - task.started_at;

			// not awaited: it resolves with the whole reply, and other tasks may end meanwhile
			void chatStore.sendMessage(formatTaskWake(task, output, seconds));
		} finally {
			if (!this.retry) this.queue = this.queue.filter((entry) => entry.task.id !== task.id);

			this.retry = false;
			this.sending = false;
		}
	}
}

export const taskWakeStore = new TaskWakeStore();
