/**
 * Whether the stage is a reader's: it presents a drawing that nobody edits, and it answers a pointer at rest
 * with what the drawing says there. The still stage of an embedded diagram says so once, before it is drawn
 * (src/embed/viewer/holdStill.ts); the stage of the app never does.
 */
let readers = false

export function aReaderLooks(): void {
  readers = true
}

export const stageIsAReaders = (): boolean => readers
