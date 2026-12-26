import { parseToolCalls } from './agentic';
import { describeToolCall } from './tool-call-phrasing';
import { formatToolCallLine } from '@ggml-org/llama-harness';
import { MessageRole } from '#lib/enums/index.ts';
import type { ApiChatCompletionToolCall, DatabaseMessage } from '#lib/types/index.ts';

export interface AtelierStep {
	/** What the tool was given, as the model wrote it. */
	args: string;
	id: string;
	label: string;
	name: string;
	/** Undefined while it runs, or when the run was cut before it answered. */
	result?: string;
	running: boolean;
}

// a reply that streams changes its last message only: the calls of the others are read once
const parsed = new Map<string, { calls: ApiChatCompletionToolCall[]; source: string }>();
const PARSED_MAX = 500;

function callsOf(message: DatabaseMessage): ApiChatCompletionToolCall[] {
	const source = message.toolCalls ?? '';

	if (!source) return [];

	const known = parsed.get(message.id);

	if (known?.source === source) return known.calls;

	if (parsed.size >= PARSED_MAX) parsed.clear();

	const calls = parseToolCalls(source);

	parsed.set(message.id, { calls, source });

	return calls;
}

/** Every tool call of a conversation, oldest first. */
export function atelierSteps(messages: DatabaseMessage[], isRunning: boolean): AtelierStep[] {
	const results = new Map<string, string>();

	for (const m of messages)
		if (m.role === MessageRole.TOOL && m.toolCallId) results.set(m.toolCallId, m.content);

	const steps: AtelierStep[] = [];

	messages.forEach((message, index) => {
		if (message.role !== MessageRole.ASSISTANT) return;

		callsOf(message).forEach((call, at) => {
			const result = call.id ? results.get(call.id) : undefined;
			// a call left without an answer by an earlier run is not running
			const isLast = !messages.slice(index + 1).some((m) => m.role !== MessageRole.TOOL);
			const running = result === undefined && isRunning && isLast;
			const name = call.function?.name ?? '';
			const args = call.function?.arguments ?? '';

			steps.push({
				args,
				// some models give every call the same id
				id: `${message.id}-${at}`,
				label: formatToolCallLine(describeToolCall(name, args, running)),
				name,
				result,
				running
			});
		});
	});

	return steps;
}
