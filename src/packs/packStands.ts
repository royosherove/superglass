/**
 * How a pack of a workspace stands for a drawing that holds a shape of it, in the order in which a drawing says
 * its sentences: no folder of its name is listed, the pack is read, or it is listed with a fault so that nothing
 * of it is read. The one list of these words, in a file that loads nothing: the page and a server can both ask it.
 */
export const PACK_STANDS = ['away', 'read', 'unreadable'] as const

export type PackStands = (typeof PACK_STANDS)[number]
