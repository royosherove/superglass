/**
 * The words for writing a what-if into the drawing (docs/design/ai-factory-spec.md, 10.6, rule 8), in their one
 * place. Simulate's command and Bottleneck's, and the row of a what-if's own menu in both views' tabs, read them
 * here, so that a person reads one name and one sentence for the one act. The verb is the one the command line
 * and the agent's chat say ("wrote the what-if into the drawing"). No import: a view's commands and its panel
 * read the words without loading a store.
 */

/** The title of both commands: the palette, the Factory menu, a tutorial's card. */
export const WRITE_WHAT_IF_TITLE = 'Write the what-if into the drawing'

/** The row of a what-if's own menu: the row names the what-if, so these words do not. */
export const WRITE_WHAT_IF_ROW = 'Write into the drawing'

/** What it does, in one sentence: the palette's second line, and the line under the row in both menus. */
export const WRITE_WHAT_IF_DOES = 'The shapes and connectors take its changes, and the what-if is removed. Undo takes it back.'

/**
 * What leads both commands' keywords: the other verbs for the act. The title they had until 24 November 2026
 * ("Make the factory so") is a row of the table of old titles (src/commands/oldTitles.ts): the palette finds a
 * command by a name it had from there, never from its keywords.
 */
export const WRITE_WHAT_IF_FOUND_BY = 'adopt apply'

/**
 * The row of a what-if's own menu, in both views' tabs, that keeps its changes in the scenario (10.6, rule 13):
 * the short form of the title of Simulate's command, for a row that names the what-if. The drawing is not
 * touched, which is what tells it from writing the what-if into the drawing.
 */
export const KEEP_WHAT_IF_ROW = 'Keep its changes in this scenario'

/**
 * What a what-if is called while the stage shows its run (as in “Add this to the what-if that is
 * shown”: one thing has one word, and “the stage” stays the name of the place). The
 * sentences of both views that name it are put together from this, so it is spelled here and nowhere else.
 */
export const WHAT_IF_SHOWN = 'what-if that is shown'

/**
 * The title of both views' command that shows the scenario with no what-if (the owner's row 46): a command says
 * the act. The state it leaves keeps its name, “No what-if”, wherever that stands as a choice or a label.
 */
export const WITHOUT_WHAT_IF_TITLE = 'Show the scenario without a what-if'
