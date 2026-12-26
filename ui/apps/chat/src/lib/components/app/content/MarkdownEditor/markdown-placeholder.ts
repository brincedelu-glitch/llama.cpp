import { type Extension, RangeSet } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin } from '@codemirror/view';

/**
 * The hint an empty editor shows, drawn by CSS from an attribute of its only line.
 *
 * CodeMirror's own placeholder is an element with text inside the editable content: Gboard reads
 * it as part of what is being written, and after a full stop puts an object replacement character
 * and the hint's first word in the message (codemirror/dev#1028). Text drawn by a pseudo-element
 * is in no node, so a keyboard has nothing to pick up.
 */
export function cssPlaceholder(text: string): Extension {
	if (!text) return [];

	const hint: DecorationSet = RangeSet.of([
		Decoration.line({ attributes: { 'data-placeholder': text } }).range(0)
	]);

	return [
		ViewPlugin.define((view) => ({ view }), {
			decorations: ({ view }) => (view.state.doc.length ? Decoration.none : hint)
		}),
		EditorView.contentAttributes.of({ 'aria-placeholder': text })
	];
}
