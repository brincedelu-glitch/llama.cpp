/**
 * The mission as it follows a compaction's summary: read from the disk each time, never
 * summarized, so it stays word for word however often the conversation is compacted.
 */
const START = '<mission_et_carnet>';
const END = '</mission_et_carnet>';
const NOTE =
	'(Relu sur le disque, à jour au moment du résumé. Ne le résume pas : il est redonné à chaque fois.)';

export function withMissionBlock(summary: string, mission: string): string {
	const clean = withoutMissionBlock(summary);

	return mission ? `${clean}\n\n${START}\n${NOTE}\n${mission}\n${END}` : clean;
}

/** A model that copied an earlier block into its summary would keep an old state alive. */
export function withoutMissionBlock(text: string): string {
	const from = text.indexOf(START);

	if (from === -1) return text.trim();

	const to = text.indexOf(END, from);

	return `${text.slice(0, from)}${to === -1 ? '' : text.slice(to + END.length)}`.trim();
}
