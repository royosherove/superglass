import { show } from '../api/fields'
import { counted } from '../extend/packs/leftSays'
import { formatCount } from '../factory/words'
import type { Drawn } from './fields'
import type { FolderByHand, HandNotWritten, HandRefused } from './folderByHand'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { FactoryFolderLimits } from './limits'
import { findingSaid } from './schema/says'
import { SPEC } from './schema/schemas'
import { FACTORY_FILE } from './tree'
import { acrossFindingSaid, filesRefusedSaid, firstNotWritten, KEPT_FOLDER, nameSaid, notWrittenSaid, pathsSaid, unwritableSaid } from './words'

/**
 * Every sentence about a factory that a person drew by hand and that is written out as a factory folder. A
 * drawing may be a stranger's: the name of a shape and the name of a fact are said as `nameSaid` says them, and
 * the value of a fact is never said. A refusal names the shape first, then what stands in the way and what to
 * change in the drawing. Like the maker, this file reads the copied schemas, so the folder's index does not
 * hand it on: a command imports it itself.
 */

/** The kinds of shape, as a refusal names one of which no file is written yet. */
const KIND_SAID: Record<Drawn, string> = {
  configuration: 'a Factory configuration',
  foreman: 'a foreman',
  worker: 'a worker',
  start: 'the start of a blueprint',
  stage: 'a stage of a blueprint',
  gate: 'a gate',
  end: 'the end of a blueprint',
  skill: 'a skill',
  automation: 'an automation',
  webhook: 'a webhook',
  runner: 'a runner',
  scorer: 'a scorer',
  benchmark: 'a benchmark',
}

/**
 * One thing that stands in the way, on one line. `command`: the command as the person types it, for the
 * sentence of a drawing with no shape of the pack. `limits`: the bounds that the maker was asked with.
 */
export function handRefusedSaid(one: HandRefused, command: string, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): string {
  const shape = 'shape' in one ? nameSaid(one.shape) : ''
  const fact = 'fact' in one ? nameSaid(one.fact) : ''
  switch (one.why) {
    case 'holdsNoFactory':
      return KEPT_FOLDER.none(command)
    case 'tooManyShapes':
      return `${formatCount(one.shapes)} shapes of the pack are more than the ${formatCount(limits.files)} files of a factory folder. Delete some.`
    case 'noCard':
      return 'The drawing has no Factory configuration shape. Add one: its name names the factory.'
    case 'secondCard':
      return `${shape}: a second Factory configuration. A factory has one: delete this shape.`
    case 'noForeman':
      return 'The drawing has no Foreman shape. Add one: a factory has one foreman.'
    case 'secondForeman':
      return `${shape}: a second foreman. A factory has one: change this shape to a Factory worker.`
    case 'workerSaysForeman':
      return `${shape}: a worker whose ${fact} says foreman. Clear that fact, or make the shape a Foreman.`
    case 'foremanSaysOther':
      return `${shape}: a foreman whose ${fact} says another role. Clear that fact.`
    case 'noModelNoHarness':
      return `${shape}: names no model and no harness for the workers. Give it one of the two.`
    case 'modelAndHarness':
      return `${shape}: names a model and a harness. A file takes one of the two: clear the other.`
    case 'harnessInPart':
      return `${shape}: its harness lacks ${fact}. Add that fact, or name a model alone.`
    case 'otherVersion':
      return `${shape}: ${fact} is not ${SPEC.version}, the one version that is written. Clear that fact.`
    case 'notWrittenYet':
      if ('fact' in one) return `${shape}: ${fact} names another part of the factory, and none is written yet. Clear that fact.`
      return `${shape}: ${KIND_SAID[one.kind]} is not written yet. Take the shape out of the drawing.`
    case 'notOfThePack':
      return `${shape}: not a shape of the pack ${SPEC.name}. Take it out of the drawing.`
    case 'diagramInside':
      return `${shape}: holds a diagram inside, which is not written yet. Take that diagram out.`
    case 'nameEmpty':
      return `${shape}: a name with no letter. Give the shape a name.`
    case 'nameWithSlash':
      return `${shape}: a slash in its name, which names a folder. Give the shape a name without one.`
    case 'nameNotDrawn':
      return `${shape}: a name that is too long or holds a mark that is not seen. Give it a plain name.`
    case 'nameNotKept':
      return `${shape}: a name that no folder of a factory may have. Give the shape another name.`
    case 'nameOnNoDisk':
      // The maker says the reason and not the other name, so this one reason is said without it.
      if (one.disk === 'oneOnADisk') return `${shape}: one name with another shape on a disk that tells no capitals apart. Rename one.`
      return `${shape}: ${unwritableSaid({ path: one.shape, why: one.disk })}. Give the shape another name.`
    case 'valueNotDrawn':
      return `${shape}: ${fact} is too long or holds a mark that is not seen. Type it again, plain.`
    case 'looksSecret':
      return `${shape}: its file would hold what looks like ${one.looks}. Take that value out of the shape.`
    case 'tooLarge':
      return `${shape}: its file would be larger than a file of a factory folder may be. Shorten its facts.`
    case 'folderTooLarge':
      return 'The files would be larger together than a factory folder may be. Shorten facts.'
    case 'unread':
      return `${shape}: ${filesRefusedSaid(one.refused)}`
    case 'spec':
      return `${shape}: ${findingSaid(one.finding)}`
    case 'across':
      return `${shape}: ${acrossFindingSaid(one.finding)}`
  }
}

type Refused = Extract<FolderByHand, { refused: unknown }>['refused']

/**
 * What a refused drawing is answered: how many things stand in the way, a line for each that the maker keeps,
 * then how many more there are, where there are more.
 */
export function handRefusedLines({ found, kept }: Refused, command: string): string[] {
  return [
    `Nothing is written: ${counted(found, 'thing')} in the drawing ${found === 1 ? 'stands' : 'stand'} in the way.`,
    ...kept.map((one) => `  ${handRefusedSaid(one, command)}`),
    ...(found > kept.length ? [`  and ${formatCount(found - kept.length)} more, ${formatCount(found)} in all: these ${formatCount(kept.length)} are the ones that --json names too.`] : []),
  ]
}

/** The same as the answer of --json has it: never the value of a fact and never what a check found as it found it. */
export const handRefusedAnswer = ({ found, kept }: Refused, command: string): { found: number; things: Array<{ kind: HandRefused['why']; shape?: string; fact?: string; sentence: string }> } => ({
  found,
  things: kept.map((one) => ({ kind: one.why, ...('shape' in one ? { shape: one.shape } : {}), ...('fact' in one ? { fact: one.fact } : {}), sentence: handRefusedSaid(one, command) })),
})

/** One thing that the drawing says and the files do not, which stops nothing. */
export function handNotWrittenSaid(one: HandNotWritten): string {
  switch (one.why) {
    case 'noPlace':
    case 'noField':
      return notWrittenSaid(one)
    case 'emptyValue':
      return `Not written: ${nameSaid(one.fact)} of ${nameSaid(one.shape)}. It says nothing: it stays in the drawing.`
    case 'lines':
      return `Not written: ${counted(one.lines, 'line')} between shapes. No line is written yet: ${one.lines === 1 ? 'it stays' : 'they stay'} in the drawing.`
    case 'noRepository':
      return `Not written: a repository. The drawing names none: add yours in ${FACTORY_FILE}.`
  }
}

/**
 * What a drawing that can be written is answered, before anything is: the name on the card, the files and
 * their bytes, their paths, then what the drawing says and the files do not.
 */
export function handFilesLines(name: string, files: ReadonlyArray<{ path: string; bytes: number }>, notWritten: readonly HandNotWritten[]): string[] {
  const bytes = files.reduce((sum, file) => sum + file.bytes, 0)
  return [`The factory folder of ${show(name)}, made from the drawing: ${counted(files.length, 'file')}, ${counted(bytes, 'byte')}.`, `Files: ${pathsSaid(files.map((file) => file.path))}.`, ...firstNotWritten(notWritten, handNotWrittenSaid)]
}

/** What the command says where its options or the folder do not fit a factory that was drawn by hand. */
export const BY_HAND = {
  noReplace: '--replace does not go with a factory that was drawn by hand: it is written into a new or an empty folder, and nothing is written over.',
  /** The last sentence of a write that ended on the way: the folder holds something by then, so the same command again is refused. */
  afterStop: 'Nothing is deleted: give a new folder, or empty this one yourself, and run the command again.',
} as const
