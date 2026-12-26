export function uuid(): string {
	if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();

	// a page over plain HTTP, as on a phone, has no randomUUID but can still draw random bytes
	const bytes = globalThis.crypto?.getRandomValues?.(new Uint8Array(16));

	if (!bytes) return (Math.random().toString(36) + Math.random().toString(36)).replaceAll('0.', '');

	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;

	const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		hex.slice(12, 16),
		hex.slice(16, 20),
		hex.slice(20)
	].join('-');
}
