import { BackgroundTaskStatus, MessageRole } from '#lib/enums/index.ts';
import type { BackgroundTask, DatabaseMessage } from '#lib/types/index.ts';
import {
	formatSeconds,
	formatTaskWake,
	knowsTaskEnded,
	parseTaskWake,
	wakesInARow
} from '#lib/utils/task-wake.ts';
import { describe, expect, it } from 'vitest';

const task: BackgroundTask = {
	command: 'cmake --build build\n  --target llama-server',
	cwd: 'G:\\llama_src',
	description: '',
	exit_code: 2,
	id: 42,
	started_at: 0,
	status: BackgroundTaskStatus.EXITED
};
const message = (part: Partial<DatabaseMessage>) => part as DatabaseMessage;
const wake = message({
	content: formatTaskWake(task, 'Code de sortie : 0\n\nfini', 130),
	isSynthetic: true,
	role: MessageRole.USER
});

describe('task wake', () => {
	it('reads back what it wrote, whatever the command printed', () => {
		expect(parseTaskWake(wake.content)).toEqual({
			agent: null,
			exitCode: '2',
			name: 'cmake --build build --target llama-server',
			time: '2 min 10 s'
		});
		expect(parseTaskWake('Bonjour')).toBeNull();
	});

	it('counts the wakes since the user last wrote', () => {
		const user = message({ content: 'Salut', role: MessageRole.USER });
		const reply = message({ content: 'ok', role: MessageRole.ASSISTANT });

		expect(wakesInARow([wake, user, reply, wake, reply, wake])).toBe(2);
		expect(wakesInARow([wake, user])).toBe(0);
	});

	it('knows a task the model asked about or was woken for', () => {
		const asked = message({
			content: 'x\n[background task 7 exited, exit code: 0]',
			role: MessageRole.TOOL
		});
		const running = message({ content: '[background task 8 running]', role: MessageRole.TOOL });

		const task = (id: number, started_at = 0) => ({ id, started_at });

		expect(knowsTaskEnded([asked], task(7))).toBe(true);
		expect(knowsTaskEnded([running], task(8))).toBe(false);
		expect(knowsTaskEnded([wake], task(42))).toBe(true);
		expect(knowsTaskEnded([wake], task(4))).toBe(false);
		// the server restarted since, and counts from 1 again
		expect(knowsTaskEnded([{ ...wake, timestamp: 1000 }], task(42, 1000))).toBe(false);
	});

	it('says how long in short', () => {
		expect([3, 60, 3720].map(formatSeconds)).toEqual(['3 s', '1 min', '1 h 2 min']);
	});
});
