/**
 * Selects the word under a screen point, so a long hold that drops the menu can still
 * reach the phone's own selection handles instead of leaving the reader stuck.
 */
const WORD_CHAR = /[\p{L}\p{N}_'’-]/u;

interface LegacyCaretDocument extends Document {
	caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
}

export function selectWordAtPoint(x: number, y: number): boolean {
	const doc = document as LegacyCaretDocument;

	let node: Node | null = null;
	let offset = 0;

	if (doc.caretRangeFromPoint) {
		const range = doc.caretRangeFromPoint(x, y);

		if (!range) return false;

		node = range.startContainer;
		offset = range.startOffset;
	} else if (doc.caretPositionFromPoint) {
		const position = doc.caretPositionFromPoint(x, y);

		if (!position) return false;

		node = position.offsetNode;
		offset = position.offset;
	} else {
		return false;
	}

	if (!node || node.nodeType !== Node.TEXT_NODE) return false;

	const text = node.textContent ?? '';
	let start = offset;
	let end = offset;

	while (start > 0 && WORD_CHAR.test(text[start - 1])) start--;
	while (end < text.length && WORD_CHAR.test(text[end])) end++;

	if (start === end) return false;

	const range = document.createRange();

	range.setStart(node, start);
	range.setEnd(node, end);

	const selection = window.getSelection();

	if (!selection) return false;

	selection.removeAllRanges();
	selection.addRange(range);

	return true;
}
