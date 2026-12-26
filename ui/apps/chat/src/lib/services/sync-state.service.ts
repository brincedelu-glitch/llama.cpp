/**
 * SyncStateService - What this browser and the harness agreed on, row by row.
 *
 * Kept in a database of its own, so the conversations' one keeps the format every build reads.
 */

import type { SyncKind } from './conversation-sync.service';
import Dexie, { type EntityTable } from 'dexie';

export interface SyncedState {
	/** Of the row as it was then: another one now means it changed here */
	hash: string;
	key: string;
	rev: number;
}

const db = new Dexie('LlamaUiSync') as Dexie & {
	facts: EntityTable<{ key: string; value: number | string }, 'key'>;
	rows: EntityTable<SyncedState, 'key'>;
};

db.version(1).stores({ facts: 'key', rows: 'key' });

export const syncKey = (kind: SyncKind, id: string) => `${kind}:${id}`;

export class SyncStateService {
	static async forget(keys: string[]): Promise<void> {
		await db.rows.bulkDelete(keys);
	}

	static async load(): Promise<{ cursor: number; home: string; rows: SyncedState[] }> {
		const [cursor, home, rows] = await Promise.all([
			db.facts.get('cursor'),
			db.facts.get('home'),
			db.rows.toArray()
		]);

		return { cursor: Number(cursor?.value ?? 0), home: String(home?.value ?? ''), rows };
	}

	/** Starts over with a harness that keeps other conversations. */
	static async reset(home: string): Promise<void> {
		await db.transaction('rw', [db.facts, db.rows], async () => {
			await db.rows.clear();
			await db.facts.bulkPut([
				{ key: 'home', value: home },
				{ key: 'cursor', value: 0 }
			]);
		});
	}

	static async save(rows: SyncedState[], cursor: number): Promise<void> {
		await db.transaction('rw', [db.facts, db.rows], async () => {
			await db.rows.bulkPut(rows);
			await db.facts.put({ key: 'cursor', value: cursor });
		});
	}
}
