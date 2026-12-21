import { ROW_LONG_PRESS_MS, ROW_LONG_PRESS_SLOP_PX } from '#lib/constants/index.ts';
import { hapticTap } from '#lib/utils/index.ts';

interface LongPressOptions {
	/** Read on every press, so a hold only counts while this holds. */
	enabled: () => boolean;
	onLongPress: () => void;
	/** Overrides ROW_LONG_PRESS_MS for this press. */
	longPressMs?: number;
	/**
	 * A hold still resting past this point drops onLongPress's effect for a text
	 * selection instead — onSelectionFallback is expected to undo it (e.g. close a menu
	 * onLongPress opened) before acting.
	 */
	selectionHoldMs?: number;
	/** Fired once, at selectionHoldMs, with the point the finger still rests on. */
	onSelectionFallback?: (x: number, y: number) => void;
}

interface Press {
	pointerId: number;
	startX: number;
	startY: number;
	lastX: number;
	lastY: number;
	timer: ReturnType<typeof setTimeout>;
	selectionTimer: ReturnType<typeof setTimeout> | null;
}

/**
 * Touch press-and-hold: a finger that rests on an element fires onLongPress, and the click
 * that follows the release is swallowed. A drift past the slop is a scroll and cancels it.
 * A finger still resting at selectionHoldMs fires onSelectionFallback instead/as well.
 */
export function useLongPress({
	enabled,
	longPressMs = ROW_LONG_PRESS_MS,
	onLongPress,
	onSelectionFallback,
	selectionHoldMs
}: LongPressOptions) {
	/** True while a finger holds the element and the hold has not fired yet. */
	let isPressing = $state(false);
	let press: Press | null = null;
	let suppressClick = false;

	function clearTimers() {
		if (!press) return;

		clearTimeout(press.timer);

		if (press.selectionTimer) clearTimeout(press.selectionTimer);
	}

	function cancel() {
		if (!press) return;

		clearTimers();
		press = null;
		isPressing = false;
	}

	function fire() {
		if (!press) return;

		isPressing = false;
		suppressClick = true;
		// a hold lands with a tap of the haptic engine, as a native one does (Android: iOS plays
		// its tick only inside a gesture's handler, and the hold fires from a timer)
		hapticTap();
		onLongPress();
	}

	function fireSelectionFallback() {
		if (!press) return;

		const { lastX, lastY } = press;

		suppressClick = true;
		cancel();
		onSelectionFallback?.(lastX, lastY);
	}

	function handlePointerDown(event: PointerEvent) {
		suppressClick = false;
		cancel();

		if (event.pointerType === 'mouse' || !event.isPrimary || !enabled()) return;

		press = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			lastX: event.clientX,
			lastY: event.clientY,
			timer: setTimeout(fire, longPressMs),
			selectionTimer:
				selectionHoldMs && onSelectionFallback
					? setTimeout(fireSelectionFallback, selectionHoldMs)
					: null
		};
		isPressing = true;
	}

	function handlePointerMove(event: PointerEvent) {
		if (!press || event.pointerId !== press.pointerId) return;

		press.lastX = event.clientX;
		press.lastY = event.clientY;

		const drift = Math.hypot(event.clientX - press.startX, event.clientY - press.startY);

		if (drift > ROW_LONG_PRESS_SLOP_PX) cancel();
	}

	/** Swallows the click that follows a hold. */
	function handleClickCapture(event: MouseEvent) {
		if (!suppressClick) return;

		suppressClick = false;
		event.stopPropagation();
		event.preventDefault();
	}

	// Android raises its own context menu for a long touch, which stands in for the hold here
	function handleContextMenu(event: MouseEvent) {
		if (!press && !suppressClick) return;

		event.preventDefault();

		if (press) {
			clearTimers();
			fire();
		}
	}

	return {
		handleClickCapture,
		handleContextMenu,
		handlePointerDown,
		handlePointerEnd: cancel,
		handlePointerMove,
		get isPressing() {
			return isPressing;
		}
	};
}
