import { speechServerUrl } from '#lib/utils/speech-server.ts';
import { describe, expect, it } from 'vitest';

describe('speech server address', () => {
	it('finds the PC from a phone', () => {
		expect(speechServerUrl('', '127.0.0.1')).toBe('http://127.0.0.1:7788');
		expect(speechServerUrl(undefined, '100.105.14.43')).toBe('http://100.105.14.43:7788');
		expect(speechServerUrl('http://localhost:7788/', 'pc.local')).toBe('http://pc.local:7788');
		expect(speechServerUrl('http://10.0.0.2:7788', '100.105.14.43')).toBe('http://10.0.0.2:7788');
		expect(speechServerUrl('nimporte quoi', 'a')).toBe('nimporte quoi');
	});
});
