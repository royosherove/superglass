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

/**
 * How much is said of what the Open Factory Spec refuses in the keys of a folder's files. One file may hold a
 * hundred thousand keys that the spec does not know: all are counted, the first are kept for --json, and the
 * first of those are printed.
 */
export interface SpecFindingsLimits {
  /** Things that are printed, a line each. */
  printed: number
  /** Things that are kept, for --json. */
  kept: number
}

export const SPEC_FINDINGS_LIMITS: SpecFindingsLimits = { printed: 20, kept: 1_000 }

/**
 * How much a factory folder is drawn with. A folder that would need more is not drawn in part: nothing is made of
 * it. The figures keep the command within about ten seconds for a folder at the bound: arranging the lines takes
 * most of that time, and it grows faster than their count.
 */
export interface FactoryDrawingLimits {
  shapes: number
  /** Lines between shapes. */
  lines: number
}

export const FACTORY_DRAWING_LIMITS: FactoryDrawingLimits = { shapes: 500, lines: 600 }
