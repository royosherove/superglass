import { show } from '../api/fields'
import { counted } from '../extend/packs/leftSays'
import { formatCount } from '../factory/words'
import { UNNAMED } from './fields'
import type { FolderByHand, HandNotWritten, HandRefused } from './folderByHand'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { FactoryFolderLimits } from './limits'
import { findingSaid } from './schema/says'
import { SPEC } from './schema/schemas'
import { FACTORY_FILE } from './tree'
import { acrossFindingSaid, filesRefusedSaid, firstNotWritten, KEPT_FOLDER, nameSaid, notWrittenSaid, pathsSaid, unwritableSaid } from './words'

/**
 * Every sentence about a factory that a person drew by hand and that is written out as a factory folder. A
 * drawing may be a stranger's: the name of a shape and the name of a fact are said as `nameSaid` says them. The
 * value of a fact and the words of a line are never said, but for the sixty units at the most of a value that
 * the check of the spec quotes where it refuses one. A refusal names the shape first, then what stands in the
 * way and what to change in the drawing. Like the maker, this file reads the copied schemas, so the folder's
 * index does not hand it on: a command imports it itself.
 */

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
    case 'runnerLinesMany':
      return `${shape}: more than one line to a runner. A shape runs on one runner: keep one line.`
    case 'notWholeNumber':
      return `${shape}: ${fact} is no whole number from 1 up, of nine digits at most. Type one, such as 4.`
    case 'notTrueOrFalse':
      return `${shape}: ${fact} says neither true nor false. Type one of the two words.`
    case 'notNumberToOne':
      return `${shape}: ${fact} is no number from 0 to 1. Type one in digits, such as 0.8.`
    case 'notNumberToHundred':
      return `${shape}: ${fact} is no number from 0 to 100. Type one in digits, such as 12.5.`
    case 'linuxNoImage':
      return `${shape}: a runner of Linux with no dockerImage. Give it that fact, or say another os.`
    case 'factOfOtherSystem':
      return `${shape}: ${fact} does not go with the os of this runner. Clear that fact, or change os.`
    case 'signatureNoScheme':
      return `${shape}: authMode says signature, and no signatureScheme says which. Add that fact.`
    case 'schemeNoSignature':
      return `${shape}: a signatureScheme goes with the authMode signature alone. Clear it, or say signature.`
    case 'skillNoDescription':
      return `${shape}: a skill with no description. Give it the fact description: when a worker uses it.`
    case 'skillWorkersMany':
      return `${shape}: more than one line from a worker to this skill. Keep one, or none for all workers.`
    case 'factNotSaid':
      return `${shape}: no ${fact}. Its file needs that fact: type it in the card of the shape.`
    case 'triggersNotRead':
      return `${shape}: ${fact} does not read. Type each as: github issue_labeled; schedule cron_fired (0 9 * * 1)`
    case 'labelsNotRead':
      return `${shape}: ${fact} does not read. Type two or more, each with a score from 0 to 1: pass 1; fail 0`
    case 'labelsOneSide':
      return `${shape}: its labels all pass or all fail. One scores at passingScore or above, one below.`
    case 'startsNothing':
      return `${shape}: no line says what this automation starts. Draw one to the start, a stage or a worker.`
    case 'startsMany':
      return `${shape}: more than one line says what this automation starts. It starts one thing: keep one.`
    case 'notWithStage':
      return `${shape}: starts a stage, which takes no ${fact} beside it. Take that out, or start a worker.`
    case 'judgesNothing':
      return `${shape}: nothing says what it judges. Draw a line to a worker or to a stage, or say scopeMode.`
    case 'judgesMixed':
      return `${shape}: says in more than one way what it judges. Keep workers, or stages, or scopeMode alone.`
    case 'judgesTwice':
      return `${shape}: two lines from this scorer to one shape. A shape is judged once: keep one line.`
    case 'benchmarkLinesMany':
      return `${shape}: more than one line from this benchmark. It judges one worker or one stage: keep one.`
    case 'noStart':
      return 'The drawing has stages and no Blueprint start. Add one, with a line to the first stage.'
    case 'noEnd':
      return 'The drawing has stages and no Blueprint end. Add one, with a line from the last stage.'
    case 'secondStart':
      return `${shape}: a second Blueprint start. A workflow has one: delete this shape.`
    case 'secondEnd':
      return `${shape}: a second Blueprint end. A workflow has one: delete this shape.`
    case 'noStage':
      return `${shape}: a start, an end or a gate with no stage. Add a Blueprint stage, or delete this shape.`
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
    case 'stageNameWithSlash':
      return `${shape}: a slash in the name of a stage, which is a key of a file. Give it a name without one.`
    case 'stageNameKept':
      return `${shape}: a word that the spec keeps for itself. Give the stage another name.`
    case 'nameOfAnotherKind':
      return `${shape}: other tools misread this name. Begin it with a letter; use no word such as yes or null.`
    case 'stageTwice':
      return `${shape}: two stages bear this name. A stage is found by its name: rename one.`
    case 'stageNameNoKey':
      return `${shape}: a name that a file cannot bear as a key. Give the stage a plain name.`
    case 'stageNoPrompt':
      return `${shape}: a stage with no prompt. Give it the fact prompt: what its worker does there.`
    case 'startNoWayOn':
      return `${shape}: no line leads on from the start. Draw a line from it to the first stage.`
    case 'stageNoWayOn':
      return `${shape}: no line leads on from this stage. Draw one to the next stage, or to the end.`
    case 'startToEnd':
      return `${shape}: a line from the start to the end. A way on from the start leads to a stage.`
    case 'wayOnNoWords':
      return `${shape}: several lines lead on, and one bears no words. Type on each when it is taken.`
    case 'stageNoWorker':
      return `${shape}: no line says who does this stage. Draw one from it to the Foreman or to a worker.`
    case 'stageWorkersMany':
      return `${shape}: more than one line to a worker. One worker does a stage: keep one line.`
    case 'gateNoStage':
      return `${shape}: no line leads to this gate. Draw one from the stage that waits for it.`
    case 'gateLinesMany':
      return `${shape}: more than one line leads to this gate. One stage waits at a gate: keep one line.`
    case 'gateNoPrompt':
      return `${shape}: a gate with no prompt. Give it the fact prompt: what the person is asked.`
    case 'gateNoOutputs':
      return `${shape}: a gate with no outputs. Give it the fact outputs: the answers a person may give.`
    case 'gateTwice':
      return `${shape}: two gates of one stage bear this name. Rename one.`
    case 'gateNameNoKey':
      return `${shape}: a name that a file cannot bear as a key. Give the gate a plain name.`
    case 'tooManyLines':
      return `The workflow makes ${formatCount(one.lines)} lines: a folder is drawn again with ${formatCount(one.most)} at most. Delete some.`
    case 'valueNotDrawn':
      return `${shape}: ${fact} is too long or holds a mark that is not seen. Type it again, plain.`
    case 'whenNotDrawn':
      return `${shape}: the words on a line from it hold a mark that is not seen. Type them again, plain.`
    case 'wordsNotPrinted':
      return `${shape}: ${fact} cannot be written so that it reads back. Shorten it, or type it again, plain.`
    case 'whenNotPrinted':
      return `${shape}: the words on a line from it cannot be written so that they read back. Shorten them.`
    case 'looksSecret':
      return `${shape}: its file would hold what looks like ${one.looks}. Take that value out of the shape.`
    case 'tooLarge':
      return `${shape}: its file would be larger than a file of a factory folder may be. Shorten its facts.`
    case 'workflowTooLarge':
      return `${shape}: its file holds the workflow and would be too large. Shorten prompts or words on lines.`
    case 'folderTooLarge':
      return 'The files would be larger together than a factory folder may be. Shorten facts.'
    case 'unread':
      return `${shape}: ${filesRefusedSaid(one.refused)}`
    case 'spec':
      return `${shape}: ${findingSaid(one.finding)}`
    case 'across':
      return `${shape}: ${acrossFindingSaid(one.finding)}`
    case 'notReadBack':
      return `${shape}: its part of the workflow does not read back as it was drawn. Give it a plain name.`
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
      return `Not written: ${counted(one.lines, 'line')} between shapes. ${one.lines === 1 ? 'It says' : 'They say'} no part of a workflow: ${one.lines === 1 ? 'it stays' : 'they stay'} in the drawing.`
    case 'wordsToWorker':
      return `Not written: the words on ${counted(one.lines, 'line')} to a worker. Such a line says who does a stage, and no more.`
    case 'wordsToPart':
      return `Not written: the words on ${counted(one.lines, 'line')} to a runner or to a skill. Such a line says which one, and no more.`
    case 'wordsFromPart':
      return `Not written: the words on ${counted(one.lines, 'line')} to what is started or judged. Such a line says which, and no more.`
    case 'endNames':
      return `Not written: the name of ${counted(one.shapes, 'shape')}. A start and an end are read back as ${UNNAMED.start} and ${UNNAMED.end}.`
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
