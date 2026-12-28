const DEFAULT_SPEECH_SERVER = 'http://127.0.0.1:7788';
const THIS_COMPUTER = new Set(['127.0.0.1', '[::1]', 'localhost']);

/**
 * Where the speech server answers. "This computer" is the PC in the setting, but on a phone it is
 * the phone: the address the page itself came from is the PC's.
 */
export function speechServerUrl(setting: unknown, pageHost: string): string {
	const text = String(setting ?? '').trim() || DEFAULT_SPEECH_SERVER;

	try {
		const url = new URL(text);

		if (THIS_COMPUTER.has(url.hostname) && pageHost && !THIS_COMPUTER.has(pageHost))
			url.hostname = pageHost;

		return url.href.replace(/\/$/, '');
	} catch {
		return text;
	}
}
