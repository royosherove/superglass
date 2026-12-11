/**
 * How much of a factory folder is looked at. Such a folder may come from somebody else, so everything has a bound:
 * what is past one is left, counted by its reason and said. SECURITY.md, "What Superglass reads from a factory
 * folder", says each figure.
 */
export interface FactoryFolderLimits {
  /** Files that are read. */
  files: number
  /** Bytes of one file. */
  fileBytes: number
  /** Bytes of the files that are read, together. */
  bytes: number
  /** Folders in a path, the factory folder itself not counted: a folder that would be one more is not entered. */
  depth: number
  /** Characters of a file's path from the folder's top. */
  path: number
  /** Names that are looked at in all: the folder is not listed past them, so that a look ends whatever a folder holds. */
  names: number
}

export const FACTORY_FOLDER_LIMITS: FactoryFolderLimits = {
  files: 400,
  fileBytes: 256 * 1024,
  bytes: 4 * 1024 * 1024,
  depth: 8,
  path: 200,
  names: 10_000,
}
