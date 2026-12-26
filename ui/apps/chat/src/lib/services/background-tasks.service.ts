/**
 * BackgroundTasksService - The commands llama-server keeps running for a conversation
 *
 * `exec_shell_command` runs every command as a task. A task outlives its call once it moves to
 * the background - the model asks for that when it starts the command, the user asks for it while
 * the command runs - and it then belongs to the conversation the call carried in its
 * `X-Conversation-Id` header, which `ToolsService` sends. Every route is scoped to the
 * conversation the request names, so every call here names one. The server side, and what each
 * route answers, is documented in `tools/server/README-dev.md`.
 *
 * No state: the tasks of the conversation the chat is on live in `backgroundTasksStore`.
 */

import {
	API_TOOLS_TASKS,
	BACKGROUND_TASKS_RETRY_MAX_MS,
	BACKGROUND_TASKS_RETRY_MS
} from '#lib/constants/index.ts';
import type {
	BackgroundTask,
	BackgroundTaskOutput,
	BackgroundTasksEvent
} from '#lib/types/index.ts';
import { apiFetch } from '#lib/utils/api-fetch.ts';
import { getAuthHeaders } from '#lib/utils/api-headers.ts';
import { keepLiveLink } from '#lib/utils/live-link.ts';
import { serverUrl } from '#lib/utils/server-config.ts';
import { parseSseJsonStream } from '#lib/utils/sse.ts';

/** llama-server gives a sign of life every 16 seconds */
const BACKGROUND_TASKS_SILENCE_MS = 35_000;

/** The query of a route that works on one task of one conversation */
function taskParams(conversationId: string, id: number): URLSearchParams {
	return new URLSearchParams({ conv_id: conversationId, id: String(id) });
}

export class BackgroundTasksService {
	/** Move a running command to the background: its call returns at once, the command goes on */
	static detach(conversationId: string, execId: number): Promise<BackgroundTask> {
		return apiFetch<BackgroundTask>(API_TOOLS_TASKS.TASKS, {
			body: JSON.stringify({ conv_id: conversationId, from_exec_id: execId }),
			method: 'POST'
		});
	}

	/**
	 * The tasks of a conversation: a `snapshot` of them, then an event every time one starts,
	 * prints or ends. The stream stays open while the page keeps reading it; a stream that goes
	 * away, or silent, is read again from a new snapshot until `signal` ends it.
	 */
	static follow(
		conversationId: string,
		onEvent: (event: BackgroundTasksEvent) => void,
		signal: AbortSignal
	): Promise<void> {
		const params = new URLSearchParams({ conv_ids: conversationId });

		return keepLiveLink({
			open: async (linkSignal) => {
				const response = await fetch(`${serverUrl(API_TOOLS_TASKS.EVENTS)}?${params}`, {
					headers: { Accept: 'text/event-stream', ...getAuthHeaders() },
					signal: linkSignal
				});

				if (!response.ok || !response.body) {
					throw new Error(`background tasks answered ${response.status}`);
				}

				return response;
			},
			read: async (response, linkSignal) => {
				for await (const { data } of parseSseJsonStream<BackgroundTasksEvent>(
					response,
					linkSignal
				)) {
					if (signal.aborted) return;

					onEvent(data);
				}
			},
			retryMaxMs: BACKGROUND_TASKS_RETRY_MAX_MS,
			retryMs: BACKGROUND_TASKS_RETRY_MS,
			signal,
			silenceMs: BACKGROUND_TASKS_SILENCE_MS
		});
	}

	/** What a task printed since `from`; `skipped` says how much the server had dropped by then */
	static output(
		conversationId: string,
		id: number,
		from: number,
		signal?: AbortSignal
	): Promise<BackgroundTaskOutput> {
		const params = taskParams(conversationId, id);

		params.set('from', String(from));

		return apiFetch<BackgroundTaskOutput>(`${API_TOOLS_TASKS.OUTPUT}?${params}`, {
			authOnly: true,
			signal
		});
	}

	/** Stop a task, with everything it started */
	static stop(conversationId: string, id: number): Promise<BackgroundTask> {
		return apiFetch<BackgroundTask>(`${API_TOOLS_TASKS.TASKS}?${taskParams(conversationId, id)}`, {
			authOnly: true,
			method: 'DELETE'
		});
	}
}
