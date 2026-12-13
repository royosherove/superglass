import { isPictureAnswer, runScenario as answered } from '../api/factory'
import type { RunReport, RunRequest } from '../api/factory'
import type { ArchDocument } from '../model/types'

/**
 * `runScenario` for a test whose drawing runs as a factory: the run that was worked out, so that its figures are
 * read without asking first whether there is one.
 * @throws Error where no run was worked out: the drawing is marked as not meant to run as a factory and no part was asked
 */
export function runScenario(document: ArchDocument, asked?: RunRequest, now?: string): RunReport {
  const answer = answered(document, asked, now)
  if (isPictureAnswer(answer)) throw new Error('No run was worked out: the drawing is marked as not meant to run as a factory and no part was asked.')
  return answer
}
