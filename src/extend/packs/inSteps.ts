/**
 * Work that is done a step at a time, so that whoever runs it can do something else between two steps. A step
 * is small and bounded: one file read and checked, one set checked. The work says nothing of when it goes on:
 * the asker does, by how it runs the steps.
 */
export type InSteps<T> = Generator<void, T, void>

/** The work done in one go: for an asker that nothing waits behind. */
export function atOnce<T>(work: InSteps<T>): T {
  let step = work.next()
  while (!step.done) step = work.next()
  return step.value
}
