/**
 * A factory folder written in the Open Factory Spec, looked at by the names and sizes of its files: which of
 * them are read, what is left and why, and every sentence about it. Pure: a door lists the folder
 * (cli/factoryFolder.ts) and hands the list over.
 */
export { FACTORY_FOLDER_LIMITS } from './limits'
export type { FactoryFolderLimits } from './limits'
export { byCodeUnit, FACTORY_FILE, factoryHolds, factoryTree, isPlace, ledByADot } from './tree'
export type { FactoryTree, FolderFile, FolderListing, Left, LeftGroup, LeftWhy, NotListed, TreeRefused } from './tree'
export { folderNamed, folderSaid, NOT_DRAWN_YET, notListedSaid, refusedSaid, USAGE } from './words'
