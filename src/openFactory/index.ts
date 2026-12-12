/**
 * A factory folder written in the Open Factory Spec: which of its files are read, what is left and why, what
 * the files say, and every sentence about it. Pure: a door lists the folder and opens its files
 * (cli/factoryFolder.ts) and hands them over.
 */
export { wordDrawn } from './draw'
export { FACTORY_DRAWING_LIMITS, FACTORY_FOLDER_LIMITS, SPEC_FINDINGS_LIMITS } from './limits'
export type { FactoryDrawingLimits, FactoryFolderLimits } from './limits'
export { blueprintCounts, isForeman } from './model'
export type { BlueprintCounts, Factory, FileRefused, OpenedFile } from './model'
export { readFactory } from './read'
export { byCodeUnit, FACTORY_FILE, factoryHolds, factoryTree, isPlace, ledByADot, notWhole, withoutUnopened, withoutUnread } from './tree'
export type { Because, FactoryTree, FolderFile, FolderListing, Left, LeftGroup, LeftWhy, Missed, NotListed, TreeRefused, Unopened } from './tree'
export { FACTORY_WITH_NO_NAME, factorySummed, filesRefusedSaid, folderNamed, folderSaid, linesLeftSaid, notListedSaid, NOTHING_MADE, refusedSaid, staysSaid, tooLargeSaid, unreadable, USAGE, warningsSaid } from './words'
export type { FactorySummed, Unreadable } from './words'
