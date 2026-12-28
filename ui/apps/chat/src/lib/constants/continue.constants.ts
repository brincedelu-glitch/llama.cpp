/* Constants of "Continue" on a reply the model had ended */

export const CONTINUE = {
	// What the model may not start with: a new reasoning, a tool call. Gemma's markers, a model
	// without them ignores them
	BANNED_MARKERS: ['<|channel>', '<|tool_call>'],

	// Tokens written before the model may end again: enough to be inside a sentence
	FORCED_TOKENS: 12
} as const;
