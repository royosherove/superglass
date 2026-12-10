/**
 * The side panel's line of the pack the one selected shape comes from, where a person copied that pack into a
 * workspace: the words, in their one place. The pack is named by its folder's name, in marks: the name the drawing
 * keeps in the id of the shape (src/packs/id.ts), which is what is known of a pack that is away too. A shape of a
 * pack that comes with the app says no such line: nearly every shape is one.
 */

/** A shape of a pack copied into the workspace, while the workspace reads the pack. */
export const fromCopiedPack = (folder: string): string => `From the pack "${folder}", copied into this workspace.`

/** A shape of a copied pack that this workspace does not read: the shape keeps its look, and the name of its pack. */
export const fromPackAway = (folder: string): string => `From the copied pack "${folder}", which is not read in this workspace.`

/** A shape that its pack no longer has, while this workspace reads the pack: `shape` is the name of the shape's file, as the shape's id keeps it. */
export const goneFromPack = (folder: string, shape: string): string => `From the copied pack "${folder}", which has no shape "${shape}" now.`
