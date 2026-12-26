/** The harness's tool that hands a file of the PC to the user, in the conversation. */
export const SEND_FILE_TOOL = 'envoyer_fichier';

export interface SentFile {
	id: string;
	name: string;
	size: number;
}

/** What the tool's result says it sent: its last line, as JSON. Null for a refusal or anything else. */
export function parseSentFile(
	toolName: string | undefined,
	result: string | undefined
): SentFile | null {
	if (toolName !== SEND_FILE_TOOL || !result) return null;

	try {
		const { envoi, nom, octets } = JSON.parse(result.trimEnd().split('\n').at(-1) ?? '');

		if (!/^[0-9a-f]{16}$/.test(envoi) || typeof nom !== 'string') return null;

		return { id: envoi, name: nom, size: Number(octets) || 0 };
	} catch {
		return null;
	}
}
