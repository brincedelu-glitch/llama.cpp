import type { MachineCard } from '#lib/services/harness.service.ts';

const MIB_PER_GIB = 1024;
/** Where a card's temperature turns to the warning colour, and to the danger one. */
const WARM_C = 75;
const HOT_C = 84;

export const gib = (mib: number | null | undefined): string =>
	mib === null || mib === undefined
		? '?'
		: (mib / MIB_PER_GIB).toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** With its unit, in MiB for what is small. */
export const memory = (mib: number): string =>
	mib < 100 ? `${Math.round(mib)} Mo` : `${gib(mib)} Go`;

export const share = (used: number | null, total: number | null): number =>
	used !== null && total ? Math.min(100, (100 * used) / total) : 0;

export const heatClass = ({ temperature }: MachineCard): string =>
	(temperature ?? 0) >= HOT_C
		? 'text-fg-danger'
		: (temperature ?? 0) >= WARM_C
			? 'text-fg-warning'
			: '';

export const shortCardName = (name: string): string =>
	name.replace(/^NVIDIA /, '').replace(/^GeForce (RTX |GTX )?/, '');

export const whole = (value: number | null): string =>
	value === null ? '?' : String(Math.round(value));
