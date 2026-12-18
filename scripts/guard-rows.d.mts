/** The tests that every new command enters a table of: no walker finds them, the tests of their folder run them. */
export const NOT_FOUND_HERE: { folder: string; files: readonly string[] }

/** Test files by their run, as paths from the root: the unit tests, and those of cli, server and mcp. */
export interface TestFiles {
  unit: string[]
  server: string[]
}

/** Every test file of a checkout (this one, where no folder is named). */
export function testFiles(root?: string): TestFiles

/** Those of them that read the whole tree: what `npm run guards` runs. */
export function guardRows(root?: string): TestFiles
