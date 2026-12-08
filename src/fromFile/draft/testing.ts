import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createFromOps } from '../../api/ops'
import type { ArchDocument } from '../../model/types'
import { draftName } from '../words'
import { tailOps } from './tail'
import type { Handed } from './tail'

/** A script for the stand-in agent of the tests (server/agent/fromFile/recordings), written by hand: no model said it. It holds what the stand-in says, and the operations before the tail. */
export interface Recording {
  says: string
  leftOut: string
  couldNotTell: string
  ops: object[]
}

export function recording(file: string): Recording {
  return JSON.parse(readFileSync(path.join(import.meta.dirname, '../../../server/agent/fromFile/recordings', `${file}.json`), 'utf8')) as Recording
}

/** A fixture of this folder as its bytes. */
export function draftFixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(import.meta.dirname, 'fixtures', name)))
}

/** The fixture `deploy.yml` as the store would hand it: its name, a card, nothing cut, no secret seen. */
export const DEPLOY: Handed = { name: 'deploy.yml', card: { hash: 'd'.repeat(64), bytes: 842, type: 'text/plain', name: 'deploy.yml' }, cut: null, sentAnyway: false }

/** Operations with the note's braces filled in, as an agent that follows the question fills them. */
export function filled(ops: readonly object[], said: Pick<Recording, 'says' | 'leftOut' | 'couldNotTell'>): object[] {
  const fill = (label: string): string =>
    label
      .replace('{your one sentence}', said.says)
      .replace(/^(Left out: )\{.*\}$/m, `$1${said.leftOut}`)
      .replace(/^(Could not tell: )\{.*\}$/m, `$1${said.couldNotTell}`)
  return ops.map((op) => ('label' in op && typeof op.label === 'string' ? { ...op, label: fill(op.label) } : op))
}

/** The tail as it is handed over, filled in. */
export const filledTail = (handed: Handed, said: Pick<Recording, 'says' | 'leftOut' | 'couldNotTell'>): object[] => filled(tailOps(handed), said)

/** The drawing one call makes of a recording's operations and the tail: what `create_diagram` leaves. */
export function drawn(handed: Handed, answer: Recording, tail: object[] = filledTail(handed, answer)): ArchDocument {
  return createFromOps(draftName(handed.name), [...answer.ops, ...tail]).doc
}
