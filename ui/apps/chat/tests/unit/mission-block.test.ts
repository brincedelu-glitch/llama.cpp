import { withMissionBlock, withoutMissionBlock } from '#lib/utils/mission-block.ts';
import { describe, expect, it } from 'vitest';

describe('mission block', () => {
	it('follows the summary, and replaces one the model copied', () => {
		const first = withMissionBlock('Résumé', 'Trier');
		const second = withMissionBlock(`${first}\nLa suite`, 'Trier, 3 faits');

		expect(first).toMatch(/^Résumé\n\n<mission_et_carnet>[^]*Trier\n<\/mission_et_carnet>$/);
		expect(second.match(/<mission_et_carnet>/g)).toHaveLength(1);
		expect(second).toContain('La suite');
		expect(second).toContain('3 faits');
	});

	it('leaves a summary without a mission alone', () => {
		expect(withMissionBlock('Résumé', '')).toBe('Résumé');
		expect(withoutMissionBlock('a <mission_et_carnet> coupé')).toBe('a');
	});
});
