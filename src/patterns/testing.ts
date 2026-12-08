import { checkDocument } from '../api/check'
import type { ArchDocument } from '../model/types'
import { drawingProblems, factoryProblems } from '../samples/standards'
import { makeFrom } from './make'
import type { Made, MakeOptions, MakeWhat } from './types'

/** What the tests of this folder share. Imported by tests alone: the standards read the scene's label layout. */

/** What the document's own check finds, in its words. */
const checked = (doc: ArchDocument): string[] => checkDocument(doc).map((finding) => finding.message)

/** How a made drawing is drawn: the examples' standard, and the document's own check. None when both are met. */
export function drawn(doc: ArchDocument): string[] {
  return [...drawingProblems(doc), ...checked(doc)]
}

/** How a drawing of somebody's own runs, and what the check finds: how it is drawn is its signer's. */
export function runs(doc: ArchDocument): string[] {
  return [...factoryProblems(doc), ...checked(doc)]
}

/** Everything a made drawing is held to: how it is drawn and how it runs. None when it is honest. */
export function held(doc: ArchDocument): string[] {
  return [...drawn(doc), ...factoryProblems(doc)]
}

/** A drawing that must be made: a refusal is the test's failure, in the refusal's own sentence. */
export function made(what: MakeWhat, opts?: MakeOptions): Made {
  const answer = makeFrom(what, opts)
  if ('refused' in answer) throw new Error(answer.refused)
  return answer
}
