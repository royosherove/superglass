/**
 * A factory folder written in the Open Factory Spec: which of its files are read, what is left and why, what
 * the files say, and every sentence about it. Pure: a door lists the folder and opens its files
 * (cli/factoryFolder.ts) and hands them over.
 */
export { acrossFiles } from './acrossFiles'
export type { AcrossFiles, AcrossFinding, NotRead } from './acrossFiles'
export { wordDrawn } from './draw'
export { FACTORY_DRAWING_LIMITS, FACTORY_FOLDER_LIMITS, SPEC_FINDINGS_LIMITS } from './limits'
export type { FactoryDrawingLimits, FactoryFolderLimits } from './limits'
export { blueprintCounts, isForeman } from './model'
export type { BlueprintCounts, Factory, FileRefused, OpenedFile } from './model'
export { readFactory } from './read'
export { looksSecret } from './secrets'
export type { LooksSecret } from './secrets'
export { byCodeUnit, FACTORY_FILE, factoryHolds, factoryTree, isPlace, ledByADot, notWhole, withoutUnopened, withoutUnread } from './tree'
export type { Because, FactoryTree, FolderFile, FolderListing, Left, LeftGroup, LeftWhy, Missed, NotListed, TreeRefused, Unopened } from './tree'
export { folderOfDrawing } from './undraw'
export type { FolderNow, NotWritten } from './undraw'
export { filesForADisk, leftOutByReason } from './write'
export type { FolderRefused, FolderWritten, InTheWay, LeftOut, LeftOutFor, LeftOutWhy, Unwritable, WriteStopped } from './write'
export { acrossFilesAnswer, acrossFilesSaid, FACTORY_WITH_NO_NAME, KEPT_FOLDER, factorySummed, filesRefusedSaid, folderNamed, folderSaid, keptSaid, linesLeftSaid, looksSecretSaid, notListedSaid, NOTHING_MADE, refusedSaid, staysSaid, tooLargeSaid, unreadable, USAGE, warningsSaid } from './words'
export type { FactorySummed, Unreadable } from './words'
