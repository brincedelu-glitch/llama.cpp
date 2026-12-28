/**
 * conversationSyncStore - The same conversations on every device
 *
 * The browser's database stays what the interface reads and writes. This store sends what changes
 * in it to the harness, brings back what the other devices changed, and shows live what the model
 * writes on another one. Whatever a page missed (closed, asleep, offline) is found again by
 * comparing every row with what was last agreed on, once per page load.
 */

import { agentsStore } from '#lib/stores/agents.svelte.ts';
import { charactersStore } from './characters.svelte';
import { placeStore } from '#lib/stores/place.svelte.ts';
import { SETTING_CONFIG_DEFAULT, SETTINGS_KEYS } from '#lib/constants/index.ts';
import { MessageRole } from '#lib/enums/index.ts';
import {
	ConversationSyncService,
	type LiveMessage,
	type LivePieces,
	type SyncEvent,
	type SyncKind,
	type SyncLine
} from '#lib/services/conversation-sync.service.ts';
import { DatabaseService, type RowRef, type SyncedRow } from '#lib/services/database.service.ts';
import { type SyncedState, syncKey, SyncStateService } from '#lib/services/sync-state.service.ts';
import { agenticStore } from '#lib/stores/agentic/index.svelte.ts';
import { chatActivityStore } from '#lib/stores/chat/activity.svelte.ts';
import { draftMessagesStore } from '#lib/stores/chat/drafts.svelte.ts';
import { chatStore } from '#lib/stores/chat/index.svelte.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { groupsStore } from '#lib/stores/groups.svelte.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import { toolsStore } from '#lib/stores/tools.svelte.ts';
import { sleep } from '#lib/utils/sleep.ts';
import { textHash } from '#lib/utils/text-hash.ts';
import { uuid } from '#lib/utils/uuid.ts';
import { toast } from 'svelte-sonner';

const KIND: Record<RowRef['table'], SyncKind> = { conversations: 'c', groups: 'g', messages: 'm' };
const TABLE = { c: 'conversations', g: 'groups', m: 'messages' } as const;
/** The settings every device shares */
const SHARED_SETTINGS = [
	SETTINGS_KEYS.SYSTEM_MESSAGE,
	// what the model reads must be the same from every device, or it reads the conversation again
	SETTINGS_KEYS.EXCLUDE_REASONING_FROM_CONTEXT,
	SETTINGS_KEYS.MAX_IMAGE_RESOLUTION,
	SETTINGS_KEYS.AGENTIC_MAX_TURNS,
	SETTINGS_KEYS.AGENTIC_AUTO_COMPACT,
	SETTINGS_KEYS.AGENTIC_AUTO_COMPACT_BUDGET_PERCENT,
	SETTINGS_KEYS.COMPACTION_PROMPT,
	SETTINGS_KEYS.COMPACTION_PRESERVED_STEPS
] as const;
const PUSH_DELAY_MS = 250;
const PUSH_RETRY_MS = 5000;
const PUSH_CHARS = 4_000_000;
const SCAN_ROWS = 200;
const LIVE_MS = 150;
/** A run that goes on with its next step ends and starts again at once */
const RUN_END_MS = 700;
/** How long an action waits to be up to date, when the harness is slow to answer */
const FRESH_MS = 2500;
const FIND_MS = 20_000;
const DEVICE_KEY = 'LlamaUi.syncDevice';

/** `later`: it can't be known yet. `never`: the user stopped the model. */
export type WakeClaim = 'later' | 'mine' | 'never' | 'other';

interface Changed {
	convId?: string;
	id: string;
	kind: SyncKind;
}

/** The same through a reload, different in another tab. */
function deviceId(): string {
	try {
		const known = sessionStorage.getItem(DEVICE_KEY);

		if (known) return known;

		const id = uuid();

		sessionStorage.setItem(DEVICE_KEY, id);

		return id;
	} catch {
		return uuid();
	}
}

class ConversationSyncStore {
	/** The page is served by a harness that keeps the conversations */
	available = $state(false);

	private changed = new Map<string, Changed>();
	private cursor = 0;
	private readonly device = deviceId();
	private hidden = $state(false);
	private home = '';
	private live = new Map<string, LiveMessage>();
	private pushTimer: ReturnType<typeof setTimeout> | undefined;
	private queue: Promise<unknown> = Promise.resolve();
	// the conversations whose run this page told the others about
	private running = $state.raw<string[]>([]);
	private scanned = false;
	private settle: () => void = () => {};
	private isSettled = false;
	private readonly settled = new Promise<void>((resolve) => {
		this.settle = () => {
			this.isSettled = true;
			resolve();
		};
	});
	private started = false;
	private state = new Map<string, SyncedState>();
	private tellAgain = false;
	private telling = false;
	private tellTimer: ReturnType<typeof setTimeout> | undefined;
	private told = { content: 0, id: '', reasoningContent: 0 };
	private toldAt = 0;
	// a link is up, and what came before it was read
	private upToDate = false;

	/**
	 * Whether this device wakes the model for a task: only one does, and only once it has what the
	 * others wrote. On an older state the task looks new, and its message would start a second
	 * branch that hides everything written since.
	 */
	async claimWake(task: string): Promise<WakeClaim> {
		// a page that just opened does not know yet whether a harness keeps the conversations
		if (!this.isSettled) await Promise.race([this.settled, sleep(FRESH_MS)]);

		if (!this.isSettled) return 'later';

		if (!this.available) return 'mine';

		if (!(await this.isFresh())) return 'later';

		try {
			const { a_toi, jamais } = await ConversationSyncService.claimWake(this.device, task);

			return jamais ? 'never' : a_toi ? 'mine' : 'other';
		} catch {
			return 'later';
		}
	}

	/** The user stopped the model: no device wakes it for this task. */
	refuseWake(task: string): void {
		if (this.available)
			void ConversationSyncService.claimWake(this.device, task, true).catch(() => {});
	}

	/** A conversation that is not in this browser may be on its way from the others. */
	async find(): Promise<void> {
		await Promise.race([this.settled, sleep(FRESH_MS)]);

		if (this.available) await Promise.race([this.pull().catch(() => {}), sleep(FIND_MS)]);
	}

	/** Brings what the other devices wrote, unless it is there already. */
	async fresh(): Promise<void> {
		if (!this.available || this.upToDate) return;

		await Promise.race([this.pull().catch(() => {}), sleep(FRESH_MS)]);
	}

	/** Like `fresh`, and says whether it worked. */
	private async isFresh(): Promise<boolean> {
		if (this.upToDate) return true;

		if (!this.scanned) return false;

		return Promise.race([
			this.pull().then(
				() => true,
				() => false
			),
			sleep(FRESH_MS).then(() => false)
		]);
	}

	start(): void {
		if (this.started) return;

		this.started = true;
		this.hidden = document.hidden;
		document.addEventListener('visibilitychange', () => (this.hidden = document.hidden));
		// the reply may go on without this page: another one takes it over at once
		window.addEventListener('pagehide', () => {
			for (const id of this.running)
				void ConversationSyncService.tell(this.device, id, { fini: true, perdu: true }, true).catch(
					() => {}
				);
		});

		DatabaseService.onRowChange(({ convId, id, table }) =>
			this.touch({ convId, id, kind: KIND[table] })
		);
		conversationsStore.onLiveUpdate = () => this.tellSoon();
		chatStore.elsewhere = {
			fresh: () => this.fresh(),
			send: (convId, text) => this.ask(convId, 'envoyer', text),
			settled: () => Promise.race([this.settled, sleep(FRESH_MS)]),
			stop: (convId) => this.ask(convId, 'arreter')
		};

		$effect.root(() => {
			// a page out of sight that does nothing lets go of its connection: a browser has few
			const wanted = $derived(!this.hidden || this.running.length > 0);

			$effect(() => {
				if (!wanted) return;

				const controller = new AbortController();

				void ConversationSyncService.follow(
					this.device,
					(event) => this.receive(event),
					() => (this.upToDate = false),
					controller.signal
				).then(() => this.settle());

				return () => {
					this.upToDate = false;
					controller.abort();
				};
			});

			$effect(() => {
				const active = conversationsStore.activeConversation?.id;
				const now = [
					...new Set([
						...chatActivityStore.localConvs,
						...this.running.filter((id) => agenticStore.isRunning(id)),
						...(active && agenticStore.isRunning(active) ? [active] : [])
					])
				];

				if (now.length === this.running.length && now.every((id) => this.running.includes(id)))
					return;

				const ended = this.running.filter((id) => !now.includes(id));

				this.running = now;
				queueMicrotask(() => {
					void this.tell();
					for (const id of ended) void this.runEnded(id);
				});
			});

			$effect(() => {
				for (const key of SHARED_SETTINGS) {
					void settingsStore.config[key];
					queueMicrotask(() => this.settingMayHaveChanged(key));
				}
			});

			// what is written elsewhere, for the conversation that just opened
			$effect(() => {
				const id = conversationsStore.activeConversation?.id;

				if (id) queueMicrotask(() => this.paint(id));
			});
		});
	}

	private applySetting(key: string, value: unknown): void {
		const known = SHARED_SETTINGS.find((shared) => shared === key);

		if (!known || settingsStore.config[known] === value) return;

		// a field left empty is '' whatever its kind
		if (value === '' || typeof value === typeof (SETTING_CONFIG_DEFAULT[known] ?? ''))
			settingsStore.updateConfig(known, value as never);
	}

	private async ask(convId: string, what: 'arreter' | 'envoyer', text?: string): Promise<boolean> {
		try {
			return (await ConversationSyncService.ask(convId, what, text)).transmis;
		} catch {
			return false;
		}
	}

	private endElsewhere(id: string): void {
		this.live.delete(id);
		chatActivityStore.setElsewhere(id, false);

		if (!this.isRunningHere(id)) chatStore.setChatReasoning(id, false);
	}

	private hear(convId: string, { id, morceaux }: LivePieces): void {
		let message = this.live.get(convId);

		if (message?.id !== id) {
			message = { content: '', id, reasoningContent: '' };
			this.live.set(convId, message);
		}

		for (const field of ['content', 'reasoningContent'] as const) {
			const piece = morceaux[field];

			if (piece) message[field] = message[field].slice(0, piece[0]) + piece[1];
		}

		this.paint(convId);
	}

	/** One at a time, in order: a pull never lands in the middle of a push. */
	private inTurn<T>(work: () => Promise<T>): Promise<T> {
		const turn = this.queue.then(work);

		this.queue = turn.catch(() => {});

		return turn;
	}

	// --- live text ---

	private isRunningHere(id: string): boolean {
		return chatActivityStore.isLocal(id) || agenticStore.isRunning(id);
	}

	/** The link is up: what each side has and the other does not. */
	private async meet(home: string): Promise<void> {
		let isFirst = false;

		if (!this.scanned || home !== this.home) {
			this.scanned = false;
			isFirst = await this.inTurn(async () => {
				await conversationsStore.initialize();

				return this.scan(home);
			});
		}

		const brought = await this.pull();

		await this.push(isFirst);
		this.upToDate = true;

		if (isFirst && brought > 0)
			toast.success('Conversations réunies', {
				description: `${brought} ${brought > 1 ? 'conversations viennent' : 'conversation vient'} de tes autres appareils.`
			});
	}

	private newPieces(convId: string): LivePieces | undefined {
		if (conversationsStore.activeConversation?.id !== convId) return undefined;

		const message = conversationsStore.activeMessages.findLast(
			(m) => m.role === MessageRole.ASSISTANT
		);

		if (!message) return undefined;

		if (this.told.id !== message.id)
			this.told = { content: 0, id: message.id, reasoningContent: 0 };

		const morceaux: LivePieces['morceaux'] = {};

		for (const field of ['content', 'reasoningContent'] as const) {
			const text = message[field] ?? '';

			// a text that got shorter was written again
			if (text.length < this.told[field]) this.told[field] = 0;

			if (text.length > this.told[field]) {
				morceaux[field] = [this.told[field], text.slice(this.told[field])];
				this.told[field] = text.length;
			}
		}

		return { id: message.id, morceaux };
	}

	/** Shows what another device is writing, once its message is here. */
	private paint(convId: string): void {
		const message = this.live.get(convId);

		if (
			!message ||
			conversationsStore.activeConversation?.id !== convId ||
			this.isRunningHere(convId)
		)
			return;

		const index = conversationsStore.findMessageIndex(message.id);
		const shown = conversationsStore.activeMessages[index];

		if (!shown) return;

		if (
			message.content.length + message.reasoningContent.length >
			shown.content.length + (shown.reasoningContent ?? '').length
		)
			conversationsStore.updateMessageAtIndex(index, {
				content: message.content,
				reasoningContent: message.reasoningContent || undefined
			});

		chatStore.setChatReasoning(convId, !message.content && message.reasoningContent !== '');
	}

	/** Reads what came after the last row seen; returns how many conversations came. */
	private pull(): Promise<number> {
		return this.inTurn(async () => {
			if (!this.scanned) return 0;

			const brought: SyncLine[] = [];

			for (let more = true; more; ) {
				const page = await ConversationSyncService.pull(this.cursor);

				if (page.identite !== this.home) return 0;

				await this.store(page.lignes, page.rev, (key) => this.changed.has(key));
				brought.push(...page.lignes);
				more = page.suite;
			}

			await this.show(brought);

			return brought.filter((line) => line.g === 'c' && !line.s).length;
		});
	}

	private push(isFirst = false): Promise<void> {
		return this.inTurn(async () => {
			while (this.scanned && this.changed.size > 0) {
				const taken = await this.takeChanged();

				if (taken.length === 0) continue;

				try {
					const answer = await ConversationSyncService.push(
						this.device,
						taken.map(({ line }) => line),
						isFirst
					);
					const sent = new Map(taken.map(({ hash, line }) => [syncKey(line.g, line.i), hash]));
					// nobody else wrote in between: no need to read our own rows again
					const news = answer.lignes
						.map((line) => line.rev ?? 0)
						.filter((rev) => rev > this.cursor);
					const isAlone = new Set(news).size === answer.rev - this.cursor;

					await this.store(
						answer.lignes,
						isAlone ? answer.rev : this.cursor,
						(key) => this.changed.has(key),
						sent
					);
					await this.show(answer.lignes.filter((line) => line.d || (line.s && line.g !== 'm')));
				} catch (error) {
					for (const { row } of taken) {
						const key = syncKey(row.kind, row.id);

						if (!this.changed.has(key)) this.changed.set(key, row);
					}

					throw error;
				}
			}
		});
	}

	// --- rows ---

	private pushSoon(delay: number): void {
		if (!this.available || !this.scanned) return;

		clearTimeout(this.pushTimer);
		this.pushTimer = setTimeout(
			() => void this.push().catch(() => this.pushSoon(PUSH_RETRY_MS)),
			delay
		);
	}

	private receive(event: SyncEvent): void {
		switch (event.genre) {
			case 'bonjour': {
				this.available = true;
				void charactersStore.load();

				const there = event.travaux.filter((run) => run.appareil !== this.device);

				for (const id of [...this.live.keys(), ...chatActivityStore.elsewhereConvs]) {
					if (!there.some((run) => run.conversation === id)) this.endElsewhere(id);
				}

				for (const run of there) {
					if (run.message) this.live.set(run.conversation, run.message);

					chatActivityStore.setElsewhere(run.conversation, true);
					this.paint(run.conversation);
				}

				// before anyone pulls: the first turn is the one that looks at what is here
				void this.meet(event.identite).catch((error) => {
					console.warn('Conversation sync failed, it tries again:', error);
					this.pushSoon(PUSH_RETRY_MS);
				});
				this.settle();
				// the house may have been updated while the link was down
				toolsStore.markServerToolsStale();
				void this.tell();

				break;
			}
			case 'demande':
				void this.serve(event);

				break;
			case 'fini':
				this.endElsewhere(event.conversation);

				// the device that ran it is gone: the server may still be writing the reply
				if (event.perdu && conversationsStore.activeConversation?.id === event.conversation)
					void chatStore.discoverActiveStream(event.conversation);

				break;
			case 'la ?':
				void this.tell();

				break;
			case 'agents':
				agentsStore.changed(event);

				break;
			case 'bulle':
				void placeStore.read();

				break;
			case 'personnages':
				void charactersStore.load();

				break;
			case 'rev':
				void this.pull().catch(() => {});

				break;
			case 'travail':
				if (!this.isRunningHere(event.conversation))
					chatActivityStore.setElsewhere(event.conversation, true);

				if (event.message) this.hear(event.conversation, event.message);

				break;
		}
	}

	private async runEnded(id: string): Promise<void> {
		await sleep(RUN_END_MS);

		if (this.running.includes(id) || !this.available) return;

		// the finished message first, so the others never see it go back
		await this.push().catch(() => {});
		await ConversationSyncService.tell(this.device, id, { fini: true }).catch(() => {});
	}

	/** Finds what changed here while no page was watching. */
	private async scan(home: string): Promise<boolean> {
		let known = await SyncStateService.load();

		const keys = await DatabaseService.getRowKeys();
		const hadChats = known.rows.some((row) => row.key.startsWith('c:'));
		const hasChats = keys.some((row) => row.table === 'conversations');
		const isFirst = known.home !== home;

		// another harness, or a browser that lost its conversations: nothing here was deleted
		if (isFirst || (hadChats && !hasChats)) {
			await SyncStateService.reset(home);
			known = { cursor: 0, home, rows: [] };
		}

		this.home = home;
		this.cursor = known.cursor;
		this.state = new Map(known.rows.map((row) => [row.key, row]));

		const here = new Set<string>();

		for (const table of ['groups', 'conversations', 'messages'] as const) {
			const ids = keys.filter((row) => row.table === table).map((row) => row.id);

			for (let from = 0; from < ids.length; from += SCAN_ROWS) {
				const some = ids.slice(from, from + SCAN_ROWS);
				const rows = await DatabaseService.getRows(table, some);

				rows.forEach((row, n) => {
					const key = syncKey(KIND[table], some[n]);

					here.add(key);

					if (row && this.state.get(key)?.hash !== textHash(JSON.stringify(row)))
						this.changed.set(key, {
							convId: row.convId as string | undefined,
							id: some[n],
							kind: KIND[table]
						});
				});
				// the page stays responsive
				await sleep(0);
			}
		}

		for (const { hash, key } of this.state.values()) {
			const kind = key[0] as SyncKind;

			// an empty hash is a row that was deleted already
			if (hash && kind !== 'r' && !here.has(key)) this.changed.set(key, { id: key.slice(2), kind });
		}

		this.scanned = true;

		for (const key of SHARED_SETTINGS) this.settingMayHaveChanged(key);

		return isFirst;
	}

	/** What another device asks of the run that goes on here. */
	private async serve(event: Extract<SyncEvent, { genre: 'demande' }>): Promise<void> {
		const { conversation, numero, quoi, texte } = event;

		if (quoi === 'arreter') {
			if (this.isRunningHere(conversation)) await chatStore.stopGenerationForChat(conversation);

			return;
		}

		if (!texte || !numero) return;

		const canTake = () =>
			this.isRunningHere(conversation) ||
			conversationsStore.activeConversation?.id === conversation;

		// taken only if the sender still waits, or it would have kept the message as well; one that
		// nobody takes stays in the sender's text box
		if (!canTake()) return;

		try {
			if (!(await ConversationSyncService.take(numero)).a_toi) return;
		} catch {
			return;
		}

		if (this.isRunningHere(conversation)) chatStore.queueForRun(conversation, texte);
		else if (canTake()) await chatStore.sendMessage(texte);
		else draftMessagesStore.returnQueuedMessage(conversation, texte, [], false);
	}

	private settingMayHaveChanged(key: string): void {
		if (!this.scanned) return;

		const known = this.state.get(syncKey('r', key));
		const value = this.settingRow(key);

		if (value && known?.hash !== textHash(JSON.stringify(value)))
			this.touch({ id: key, kind: 'r' });
	}

	/** Undefined for a setting nobody has changed here. */
	private settingRow(key: string): Record<string, unknown> | undefined {
		const known = key as (typeof SHARED_SETTINGS)[number];
		const valeur = settingsStore.config[known] ?? '';
		const isDefault = valeur === '' || valeur === SETTING_CONFIG_DEFAULT[known];

		return isDefault && !this.state.has(syncKey('r', key)) ? undefined : { valeur };
	}

	/** Brings the screen in line with the rows that came. */
	private async show(lines: SyncLine[]): Promise<void> {
		if (lines.length === 0) return;

		if (lines.some((line) => line.g === 'g')) await groupsStore.reload();

		await conversationsStore.showSynced(
			{
				conversations: lines.some((line) => line.g === 'c'),
				deleted: lines.filter((line) => line.g === 'c' && line.s).map((line) => line.i),
				messageIds: new Set(lines.filter((line) => line.g === 'm').map((line) => line.i)),
				touched: new Set(lines.map((line) => (line.g === 'm' ? (line.c ?? '') : line.i)))
			},
			(id) => this.isRunningHere(id)
		);

		const active = conversationsStore.activeConversation?.id;

		if (active) this.paint(active);
	}

	/** Writes rows as the harness gave them, and remembers them as agreed on. */
	private async store(
		lines: SyncLine[],
		cursor: number,
		isPending: (key: string) => boolean,
		sent?: Map<string, string>
	): Promise<void> {
		const rows: SyncedRow[] = [];

		for (const { d, g, i, rev = 0, s } of lines) {
			if (g === 'r' || (!s && !d)) continue;

			// one this browser has already, from another tab or from its own push
			if (!sent && (this.state.get(syncKey(g, i))?.rev ?? 0) >= rev) continue;

			rows.push({ data: s ? null : d!, id: i, table: TABLE[g] });
		}

		const refKey = (row: RowRef) => syncKey(KIND[row.table], row.id);
		const stored = new Set(
			(await DatabaseService.applySyncedRows(rows, (row) => isPending(refKey(row)))).map(refKey)
		);
		const agreed: SyncedState[] = [];

		for (const { d, g, i, rev = 0, s } of lines) {
			const key = syncKey(g, i);

			if (g === 'r') {
				if (d && !isPending(key)) {
					this.applySetting(i, d.valeur);
					agreed.push({ hash: textHash(JSON.stringify(d)), key, rev });
				} else if (sent) {
					agreed.push({ hash: sent.get(key) ?? '', key, rev });
				}

				continue;
			}

			if (d || s) {
				if (stored.has(key)) agreed.push({ hash: s ? '' : textHash(JSON.stringify(d)), key, rev });
			} else if (sent) {
				agreed.push({ hash: sent.get(key) ?? '', key, rev });
			}
		}

		for (const row of agreed) this.state.set(row.key, row);

		this.cursor = Math.max(this.cursor, cursor);
		await SyncStateService.save(agreed, this.cursor);
	}

	/** The next rows to send, out of the ones that changed. */
	private async takeChanged(): Promise<{ hash: string; line: SyncLine; row: Changed }[]> {
		const taken: { hash: string; line: SyncLine; row: Changed }[] = [];

		let chars = 0;

		for (const kind of ['g', 'c', 'm', 'r'] as const) {
			const rows = [...this.changed.values()].filter((row) => row.kind === kind);

			for (let from = 0; from < rows.length; from += SCAN_ROWS) {
				if (chars > PUSH_CHARS) return taken;

				const some = rows.slice(from, from + SCAN_ROWS);

				// before the read: a write that comes after it marks the row again
				for (const row of some) this.changed.delete(syncKey(kind, row.id));

				const found =
					kind === 'r'
						? some.map((row) => this.settingRow(row.id))
						: await DatabaseService.getRows(
								TABLE[kind],
								some.map((row) => row.id)
							);

				some.forEach((row, n) => {
					const key = syncKey(kind, row.id);
					const known = this.state.get(key);
					const data = found[n];

					if (!data) {
						// never sent, or deleted for everyone already
						if (known?.hash)
							taken.push({
								hash: '',
								line: { base: known.rev, c: row.convId ?? 'inconnue', g: kind, i: row.id, s: true },
								row
							});

						return;
					}

					const text = JSON.stringify(data);
					const hash = textHash(text);

					if (known?.hash === hash) return;

					chars += text.length;
					taken.push({
						hash,
						line: {
							base: known?.rev ?? 0,
							c: data.convId as string | undefined,
							d: data,
							g: kind,
							i: row.id
						},
						row
					});
				});
			}
		}

		return taken;
	}

	/** Tells the others which runs go on here, with what was written since the last time. */
	private async tell(): Promise<void> {
		if (!this.available || this.running.length === 0) return;

		if (this.telling) {
			this.tellAgain = true;

			return;
		}

		this.telling = true;
		this.toldAt = Date.now();

		try {
			for (const id of this.running) {
				const attend = agenticStore.getPendingPermissionRequest(id) !== null;
				const message = this.newPieces(id);
				const answer = await ConversationSyncService.tell(this.device, id, { attend, message });

				if (answer.recommencer) this.told = { content: 0, id: '', reasoningContent: 0 };
			}
		} catch {
			// the next sign of life says it all again
			this.told = { content: 0, id: '', reasoningContent: 0 };
		} finally {
			this.telling = false;
		}

		if (this.tellAgain) {
			this.tellAgain = false;
			setTimeout(() => void this.tell(), LIVE_MS);
		}
	}

	private tellSoon(): void {
		if (!this.available || this.running.length === 0) return;

		if (this.tellTimer !== undefined) return;

		this.tellTimer = setTimeout(
			() => {
				this.tellTimer = undefined;
				void this.tell();
			},
			Math.max(0, LIVE_MS - (Date.now() - this.toldAt))
		);
	}

	private touch(row: Changed): void {
		this.changed.set(syncKey(row.kind, row.id), row);
		this.pushSoon(PUSH_DELAY_MS);
	}
}

export const conversationSyncStore = new ConversationSyncStore();
