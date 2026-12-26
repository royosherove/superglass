/** The tests that hold a made file, as paths from the root. */
export const MAKERS: readonly string[]

/** A kept list that a shape has a line in, and how a line names its shape or its picture. */
export interface KeptList {
  file: string
  idOf: (line: string) => string
}
export const KEPT_LISTS: readonly KeptList[]

/** The texts that hold every example as it was, as paths from the root. */
export const EXAMPLE_TEXTS: readonly string[]

/** The id of the example that holds every shape of a family of the factory. */
export const EVERY_SHAPE_EXAMPLE: string

/** Every made file of a checkout (this one, where no folder is named), as paths from its root. */
export function madeFiles(root?: string): string[]

/** What a kept list gained, and the ids of its older lines that changed, went or moved. */
export interface KeptDiffers {
  added: number
  changed: string[]
  went: string[]
  moved: string[]
}
export function keptDiffers(before: string, after: string, idOf: (line: string) => string): KeptDiffers

/** The differing lines of a text of the examples that are not of the example that holds every shape, by their first word. */
export function strayExampleLines(before: string, after: string): string[]

/** A turned line: the id it names and the file it stands in. */
export interface TurnedLine {
  id: string
  file: string
}

/** What a run changed: the files written, the lines the kept lists gained, and the lines a new shape must not turn. */
export interface Change {
  written: string[]
  added: number
  changed: TurnedLine[]
  went: TurnedLine[]
  moved: TurnedLine[]
  strays: TurnedLine[]
}
export function whatChanged(before: Record<string, string>, after: Record<string, string>): Change

export function sentenceOf(change: Change, how?: { failed?: boolean; inRed?: (words: string) => string }): string
export function exitCodeOf(change: Change, failed: boolean): 0 | 1 | 2
