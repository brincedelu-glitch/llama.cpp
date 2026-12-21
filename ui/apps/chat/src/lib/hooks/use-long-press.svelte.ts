import { ROW_LONG_PRESS_MS, ROW_LONG_PRESS_SLOP_PX } from '#lib/constants/index.ts';
import { hapticTap } from '#lib/utils/index.ts';

interface LongPressOptions {
	/** Read on every press, so a hold only counts while this holds. */
	enabled: () => boolean;
	/** Fired with the point the finger rests on, so a caller without a real pointer
	 *  event (e.g. a menu opened by a synthetic contextmenu dispatch) can still position
	 *  from it. */
	onLongPress: (x: number, y: number) => void;
	/** Overrides ROW_LONG_PRESS_MS for this press. */
	longPressMs?: number;
	/**
	 * A hold still resting past this point fires onSelectionFallback — the caller is
	 * expected to undo whatever onLongPress opened before acting on it.
	 */
	selectionHoldMs?: number;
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
 * A finger still resting at selectionHoldMs fires onSelectionFallback instead.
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
		onLongPress(press.lastX, press.lastY);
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

	// Android raises its own context menu for a long touch, with the real touch point
	// already on the event: preventDefault keeps the OS's own menu off, then the event
	// keeps bubbling (never stopped here) so an enabled ContextMenu.Trigger around this
	// element opens from it directly, positioned at the real point for free.
	function handleContextMenu(event: MouseEvent) {
		if (!press && !suppressClick) return;

		event.preventDefault();

		if (press) {
			clearTimeout(press.timer);
			isPressing = false;
			suppressClick = true;
			hapticTap();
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
