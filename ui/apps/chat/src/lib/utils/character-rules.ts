/**
 * What a conversation with a character does differently, for the parts of the app that must not
 * know the store that knows: charactersStore fills it in. Until it does, a character has no tools.
 */
export const characterRules = {
	/** The PC's tools are on for this character. */
	allowsTools: (_characterId: string): boolean => false,
	/** The date and the context usage stay out of what the user says. */
	isStory: (_conversationId: string): boolean => false
};
