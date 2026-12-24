import { LONGEST_SHOWN, show, showWhole } from '../api/fields'
import { counted } from '../extend/packs/leftSays'
import { formatCount } from '../factory/words'
import { yamlRefusedSaid } from '../yaml'
import type { AcrossFiles, AcrossFinding } from './acrossFiles'
import { cutMarked } from './cut'
import type { LinesLeft } from './draw'
import { END, SPAWNABLE_BY } from './fields'
import type { Stays } from './fields'
import { FACTORY_DRAWING_LIMITS, FACTORY_FOLDER_LIMITS, SPEC_FINDINGS_LIMITS } from './limits'
import type { FactoryDrawingLimits, FactoryFolderLimits, SpecFindingsLimits } from './limits'
import { blueprintCounts, isForeman } from './model'
import type { BlueprintCounts, Factory, FileRefused } from './model'
import type { LooksSecret } from './secrets'
import { FACTORY_FILE, factoryHolds, notWhole, placeOf } from './tree'
import type { Because, FactoryHolds, FactoryTree, LeftGroup, Missed, MissedWhy, NotListed, Place, TreeRefused } from './tree'
import type { FolderNow, NotWritten } from './undraw'
import type { FolderRefused, FolderWritten, InTheWay, LeftOutFor, LeftOutWhy, Unwritable, WriteStopped } from './write'

/**
 * Every sentence about a factory folder (Open Factory Spec). A folder may be a stranger's and so may every name
 * in it and every word of its files: a name is said as `nameSaid` says it, a word of a file as the app says
 * every text back, and of the files only the factory's name, its version and the names of its foremen are said.
 */

/** A name that is letters, digits, ".", "-", "_" and "/" alone reads as itself in a sentence. */
const PLAIN = /^[A-Za-z0-9._/-]+$/

/**
 * A name or a path of the folder as a sentence says it: bare where it is plain and no longer than a message
 * shows; else as the app says every text back, sixty units of it on one line, with each mark that no person sees
 * written out, between quotation marks that it cannot close.
 */
export const nameSaid = (name: string): string => (name.length <= LONGEST_SHOWN && PLAIN.test(name) ? name : show(name))

/**
 * The folder itself as a sentence says it. Its path may be a stranger's too (a folder out of an archive keeps
 * its name), so it is said as a name inside it is, but whole, for a person to read which folder it is: bare
 * where it is plain, else between quotation marks that it cannot close, with each mark that no person sees
 * written out. `longest`: the longest path that the system takes: a longer text is no path, and is said as
 * every text is.
 */
export const folderNamed = (folder: string, longest: number): string => (folder.length > longest ? show(folder) : PLAIN.test(folder) ? folder : showWhole(folder))

/** What is said one by one, then how many more there are where `count` is more than what is said. */
const andMore = (said: readonly string[], count: number): string => (count > said.length ? `${said.join(', ')} and ${formatCount(count - said.length)} more` : said.join(', '))

/** Names one by one, then how many more there are where `count` is more than the names. */
const several = (names: readonly string[], count: number): string => andMore(names.map(nameSaid), count)

/** The most workers that are named. */
const MOST_WORKERS = 12

/** What a file of the spec is counted as where it was not read; what stands under `stages` is a file "in stages". */
const MISSED_AS: Record<Exclude<Place['kind'], 'factory'>, string> = { worker: 'worker', automation: 'automation', runner: 'runner', webhook: 'webhook', skill: 'skill file', scorer: 'scorer', benchmark: 'benchmark', task: 'task', stageFile: 'file' }

/** "1 worker not read", "2 files in stages not read": what was missed by its kind, a folder as a folder. */
function missedSaid(missed: readonly Missed[]): string[] {
  const nouns = missed.map(({ path }) => {
    const place = placeOf(path)
    return place === null || place.kind === 'factory' ? 'folder' : MISSED_AS[place.kind]
  })
  return [...Object.values(MISSED_AS), 'folder'].flatMap((noun) => {
    const many = nouns.filter((one) => one === noun).length
    return many === 0 ? [] : [`${counted(many, noun)}${noun === MISSED_AS.stageFile ? ' in stages' : ''} not read`]
  })
}

/** "factory.yaml; 3 workers: coder, foreman, reviewer; 2 automations; 1 runner; 1 scorer not read." `missed`: what of the spec was not read. */
function holdsSaid(holds: FactoryHolds, missed: readonly Missed[]): string {
  const kinds: ReadonlyArray<readonly [one: string, many: number]> = [
    ['automation', holds.automations.length],
    ['runner', holds.runners.length],
    ['webhook', holds.webhooks.length],
    ['skill', holds.skills.length],
    ['scorer', holds.scorers.length],
    ['benchmark', holds.benchmarks.length],
  ]
  const parts = [
    FACTORY_FILE,
    ...(holds.workers.length > 0 ? [`${counted(holds.workers.length, 'worker')}: ${several(holds.workers.slice(0, MOST_WORKERS), holds.workers.length)}`] : []),
    ...kinds.filter(([, many]) => many > 0).map(([one, many]) => counted(many, one)),
    ...(holds.stageFiles > 0 ? [`${counted(holds.stageFiles, 'file')} in stages`] : []),
    ...missedSaid(missed),
  ]
  return `${parts.join('; ')}.`
}

/** One reason of what was not read, with how many it left. */
function leftSaid({ why, count, paths }: LeftGroup, limits: FactoryFolderLimits): string {
  const many = count ?? 0
  switch (why) {
    case 'notPartOfTheSpec':
      return `${several(paths, many)} (not part of the spec)`
    case 'leftOut':
      return `${several(paths, many)} (left out)`
    case 'link':
      return `${counted(many, 'link')} (not followed)`
    case 'dot':
      return `${counted(many, 'name')} that ${many === 1 ? 'begins' : 'begin'} with a dot`
    case 'tooMany':
      return `${counted(many, 'file')} more than the ${formatCount(limits.files)} that are read`
    case 'tooLarge':
      return `${counted(many, 'file')} of more than ${formatCount(limits.fileBytes)} bytes`
    case 'tooMuch':
      return `${counted(many, 'file')} that would take the folder past ${formatCount(limits.bytes)} bytes`
    case 'tooDeep':
      return `${counted(many, 'folder')} more than ${formatCount(limits.depth)} folders deep`
    case 'longPath':
      return `${counted(many, 'path')} of more than ${formatCount(limits.path)} characters`
    case 'notAFile':
      return `${counted(many, 'name')} that ${many === 1 ? 'is' : 'are'} neither a file nor a folder`
    case 'unseen':
      return `${counted(many, 'name')} that could not be looked at`
    case 'unlisted':
      return `${counted(many, 'folder')} that could not be listed`
    case 'unopened':
      return `${counted(many, 'file')} that could not be opened`
    case 'severalNames':
      return `${counted(many, 'file')} with more than one name (${many === 1 ? 'a hard link' : 'hard links'})`
    case 'unread':
      return `${counted(many, 'file')} whose content could not be read`
    case 'notLookedAt':
      return `every name after the first ${formatCount(limits.names)}`
  }
}

/** Why the answer about a folder ends with no diagram. */
export const NOTHING_MADE = {
  dryRun: 'Nothing was made: --dry-run reads the folder and writes nothing.',
  notWhole: 'Nothing was made: a factory folder is drawn whole or not at all.',
} as const

/** The name of the diagram of a factory whose factory.yaml gives it none. */
export const FACTORY_WITH_NO_NAME = 'Factory'

/** Why a folder that was read is not drawn: it would need more than a drawing of a factory folder may have. */
export function tooLargeSaid(shapes: number, lines: number, limits: FactoryDrawingLimits = FACTORY_DRAWING_LIMITS): string {
  return `Nothing was made: this folder needs ${counted(shapes, 'shape')} and ${counted(lines, 'line')}, and a factory folder is drawn with ${formatCount(limits.shapes)} shapes and ${formatCount(limits.lines)} lines at the most.`
}

/** The most warnings of a drawing that are printed, each on a line of its own. */
const MOST_WARNINGS = 5

/**
 * What the app warns of in the drawing of a folder, as the answer prints it: the first few warnings, then how
 * many more there are and where each can be read. A folder may be a stranger's, and one small file can give a
 * warning for every line of the drawing.
 */
export function warningsSaid(warnings: readonly string[]): string[] {
  const more = warnings.length - MOST_WARNINGS
  return more > 0 ? [...warnings.slice(0, MOST_WARNINGS), `${counted(more, 'more warning')} ${more === 1 ? 'is' : 'are'} not shown here: --json has them all.`] : [...warnings]
}

/** "a, b and c". */
const listed = (parts: readonly string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`)

/** Each kind of thing that stays in the folder, as one and as several. */
const STAYS_AS: Record<keyof Stays, (count: number) => string> = {
  prompts: (count) => counted(count, 'prompt'),
  rubrics: (count) => counted(count, 'rubric'),
  conditions: (count) => counted(count, 'condition'),
  inputsAndOutputs: (count) => (count === 1 ? '1 input or output' : `${formatCount(count)} inputs and outputs`),
  descriptions: (count) => counted(count, 'description'),
  setupCommands: (count) => counted(count, 'setup command'),
  skills: (count) => `the text of ${counted(count, 'skill')}`,
}

/** What stays in the folder and is not drawn, counted by its kind; nothing where nothing stays. */
export function staysSaid(stays: Stays): string[] {
  const kinds = (Object.keys(STAYS_AS) as Array<keyof Stays>).filter((kind) => stays[kind] > 0)
  return kinds.length === 0 ? [] : [`Stays in the folder, not drawn: ${listed(kinds.map((kind) => STAYS_AS[kind](stays[kind])))}.`]
}

/** The lines that the files say and the drawing does not have; nothing where it has them all. */
export function linesLeftSaid({ inside, missing }: LinesLeft): string[] {
  const parts = [...(inside > 0 ? [`${counted(inside, 'line')} to a stage inside another stage`] : []), ...(missing > 0 ? [`${counted(missing, 'line')} to something that is not in the folder`] : [])]
  return parts.length === 0 ? [] : [`Not drawn: ${listed(parts)}.`]
}

/** What the files of a factory say of it in figures and names, as the answer of --json has it. */
export interface FactorySummed extends BlueprintCounts {
  /** The factory's `name` and `schemaVersion` as written, no longer than a path may be; null where factory.yaml has none. */
  name: string | null
  schemaVersion: string | null
  /** False where factory.yaml has no blueprint: one that holds nothing counts nothing too. */
  blueprint: boolean
  /** The names of the workers whose role is the foreman's. */
  foremen: string[]
}

const NO_BLUEPRINT: BlueprintCounts = { stages: 0, stagesInside: 0, gates: 0, transitions: 0 }

/** A word of a file or a path as the answer of --json has it: cut where it is longer than a path may be, and then ended by three dots as one mark. */
export const cutAsAPath = (word: string): string => cutMarked(word, FACTORY_FOLDER_LIMITS.path)

export function factorySummed(factory: Factory): FactorySummed {
  return {
    name: factory.name === undefined ? null : cutAsAPath(factory.name),
    schemaVersion: factory.schemaVersion === undefined ? null : cutAsAPath(factory.schemaVersion),
    blueprint: factory.blueprint !== undefined,
    ...(factory.blueprint === undefined ? NO_BLUEPRINT : blueprintCounts(factory.blueprint)),
    foremen: factory.workers.filter(isForeman).map((worker) => worker.name),
  }
}

/** The most foremen that are named. */
const MOST_FOREMEN = 12

/**
 * Who the foreman is: the names are words of a stranger's folder, each said as the app says every text back.
 * `everyWorkerRead`: false where a worker's file may be among what was not read: no foreman is then said of
 * the workers that were read alone.
 */
function foremenSaid(foremen: readonly string[], everyWorkerRead: boolean): string {
  if (foremen.length === 0) return everyWorkerRead ? 'no worker has workerRole foreman' : 'no worker that was read has workerRole foreman'
  if (foremen.length === 1) return `the foreman is ${show(foremen[0])}`
  const named = foremen.slice(0, MOST_FOREMEN).map((name) => show(name)).join(', ')
  return `${formatCount(foremen.length)} workers are foremen: ${foremen.length > MOST_FOREMEN ? `${named} and ${formatCount(foremen.length - MOST_FOREMEN)} more` : named}`
}

/** '"cve-remediation", schemaVersion v1alpha1: 5 stages, 1 gate, 11 transitions; the foreman is "foreman".' */
function factorySaid(factory: Factory, everyWorkerRead: boolean): string {
  const { name, schemaVersion, stages, stagesInside, gates, transitions, foremen } = factorySummed(factory)
  const blueprint = factory.blueprint === undefined ? 'no blueprint' : `${counted(stages, 'stage')}${stagesInside > 0 ? ` (${formatCount(stagesInside)} of them inside another stage)` : ''}, ${counted(gates, 'gate')}, ${counted(transitions, 'transition')}`
  return `${name === null ? 'A factory with no name' : show(name)}, ${schemaVersion === null ? 'no schemaVersion' : `schemaVersion ${nameSaid(schemaVersion)}`}: ${blueprint}; ${foremenSaid(foremen, everyWorkerRead)}.`
}

/** The most files and folders that could not be read which are named, each on a line of its own. */
const MOST_NAMED = 5

/** The line on which a file could not be read; null where the reason is of the whole file. */
const lineOf = (refused: FileRefused): number | null => (refused.refused === 'yaml' ? refused.why.line : refused.refused === 'noMapping' ? refused.line : null)

/** Why a file that was opened could not be read, as a sentence of its own. */
function whyUnread(refused: FileRefused): string {
  switch (refused.refused) {
    case 'notText':
      return 'the file is not text in UTF-8.'
    case 'noClosingFence':
      return 'no second line of three dashes (---) closes the settings at the top of the file.'
    case 'noMapping':
      return 'this file holds a list or a single text, not keys with values (key: value).'
    case 'yaml':
      return yamlRefusedSaid(refused.why)
  }
}

/** After the sentence of a file with several names: which of them a write that was cut left beside it, for the person to remove. Nothing where there is none. */
function besideSaid(leftover: readonly string[] = []): string {
  if (leftover.length === 0) return ''
  const [are, leaves, those] = leftover.length === 1 ? ['One of its names is', 'leaves one', 'that name'] : ['Among its names are', 'leaves them', 'those names']
  return ` ${are} ${pathsSaid(leftover)} beside it, as a write that was cut ${leaves}: you may remove ${those}.`
}

/** Why a file or a folder of the spec was not read, as a sentence of its own. `refused`: what its reading said, where it was opened. */
function whyMissed({ why, because, leftover }: Missed, refused: FileRefused | undefined, limits: FactoryFolderLimits): string {
  switch (why) {
    case 'link':
      return 'this is a link, and a link is not followed.'
    case 'tooMany':
      return `it comes after the ${formatCount(limits.files)} files that are read.`
    case 'tooLarge':
      return `the file has more than ${formatCount(limits.fileBytes)} bytes.`
    case 'tooMuch':
      return `it would take the folder past ${formatCount(limits.bytes)} bytes.`
    case 'tooDeep':
      return `it is more than ${formatCount(limits.depth)} folders deep.`
    case 'longPath':
      return `its path has more than ${formatCount(limits.path)} characters.`
    case 'notAFile':
      return 'it is neither a file nor a folder.'
    case 'unseen':
      return 'it could not be looked at.'
    case 'unlisted':
      return 'the folder could not be listed.'
    case 'unopened':
      return because === 'noPermission' ? 'you have no permission to open this file.' : 'the file could not be opened.'
    case 'severalNames':
      return `the file has more than one name (a hard link), and such a file is not read.${besideSaid(leftover)}`
    case 'unread':
      return refused === undefined ? 'the file could not be read.' : whyUnread(refused)
  }
}

/** A file or a folder of the spec that could not be read, as the answer of --json has it: `line` is null where the reason is not of one line. */
export interface Unreadable {
  path: string
  line: number | null
  reason: string
}

/** Each file and folder of the spec that could not be read, in the tree's order, a path cut as a word of a file is. */
export function unreadable(tree: FactoryTree, factory: Factory, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): Unreadable[] {
  return tree.missed.map((one) => {
    const refused = one.why === 'unread' ? factory.unread.find((file) => file.file === one.path) : undefined
    return { path: cutAsAPath(one.path), line: refused === undefined ? null : lineOf(refused), reason: whyMissed(one, refused, limits) }
  })
}

/** "runners/box.yaml, line 3: this file uses an anchor (&name). ..."; so is said whatever is said of a place in a file. */
const unreadableSaid = ({ path, line, reason }: Unreadable): string => `${nameSaid(path)}${line === null ? '' : `, line ${line}`}: ${reason}`

/** What could not be read, a line each under "Not read": the first few, then how many more there are and where each is named. */
function unreadableLines(all: readonly Unreadable[]): string[] {
  const named = all.slice(0, MOST_NAMED).map((one) => `  ${unreadableSaid(one)}`)
  return all.length > MOST_NAMED ? [...named, `  and ${formatCount(all.length - MOST_NAMED)} more: --json names them all.`] : named
}

/** One thing that the folder lacks, as a sentence of its own: a name of a file is said as the app says every text back. */
function lackSaid(finding: AcrossFinding): string {
  switch (finding.kind) {
    case 'workerNotThere':
      return `the worker ${show(finding.name)} is named here, and the folder has no worker of that name.`
    case 'runnerNotThere':
      return `the runner ${show(finding.name)} is named here, and the folder has no runner of that name.`
    case 'wayOnToNoStage':
      return `this transition goes to ${show(finding.name)}. No stage at this level has that name, and it is not ${show(END)}.`
    case 'endNotReached':
      return `the transitions ${finding.stage === undefined ? 'of the blueprint' : `inside the stage ${show(finding.stage)}`} never lead from start to end.`
    case 'noRubric':
      return 'this scorer has no rubric: no text follows its settings.'
    case 'blueprintWorkerNotForeman':
      return `the worker ${show(finding.name)} runs the blueprint here. The spec asks for the foreman there, and this worker is not the foreman.`
    case 'spawnableByWithBlueprint':
      return `this worker has the key ${SPAWNABLE_BY}. The spec asks for none where ${FACTORY_FILE} has a blueprint: the blueprint says who starts whom.`
    case 'stageNotThere':
      return `the stage ${show(finding.name)} is named here, and the blueprint has no stage of that name.`
    case 'stageWithNoBlueprint':
      return `the stage ${show(finding.name)} is named here, and ${FACTORY_FILE} has no blueprint with stages.`
    case 'taskNotThere':
      return `the task ${show(finding.name)} is in this list, and the suite has no file of that name under tasks.`
    case 'taskListedTwice':
      return `the task ${show(finding.name)} is in this list more than once. The spec asks for each task once.`
    case 'taskNotListed':
      return 'this task file is not in the list of tasks of its suite.'
  }
}

/** One thing that a folder lacks across its files, as a line of its own: the file, the line where there is one, and what is asked. */
export const acrossFindingSaid = (finding: AcrossFinding): string => unreadableSaid({ path: finding.file, line: finding.line, reason: lackSaid(finding) })

/**
 * What the spec asks for across the files of a folder and the folder does not meet, as the answer prints it
 * after the check of the keys: how many things, then a line each for the first of them, then how many more
 * there are and where they are named. A thing may be missing, or be in the folder against a rule. Nothing
 * where nothing was found.
 */
export function acrossFilesSaid({ found, kept }: AcrossFiles, limits: SpecFindingsLimits = SPEC_FINDINGS_LIMITS): string[] {
  if (found === 0) return []
  const printed = kept.slice(0, limits.printed)
  const more = found - printed.length
  return [
    `The spec also asks for ${counted(found, 'thing')} that this folder does not meet:`,
    ...printed.map((finding) => `  ${acrossFindingSaid(finding)}`),
    ...(more > 0 ? [`  and ${formatCount(more)} more: --json names ${found > kept.length ? `the first ${formatCount(kept.length)} of them` : 'them'}.`] : []),
  ]
}

/** What a folder lacks across its files, as the answer of --json has it: `line` is null where the thing is of the whole file. */
export interface AcrossFilesAnswer {
  /** How many things, in all. */
  found: number
  /** The first of them: a path is cut as a word of a file is. */
  things: Array<{ file: string; line: number | null; kind: AcrossFinding['kind']; sentence: string }>
}

export const acrossFilesAnswer = ({ found, kept }: AcrossFiles): AcrossFilesAnswer => ({ found, things: kept.map((finding) => ({ file: cutAsAPath(finding.file), line: finding.line, kind: finding.kind, sentence: lackSaid(finding) })) })

/** The reasons that --leave-out takes away: the file was listed as one that is read. */
const CAN_BE_LEFT_OUT: readonly MissedWhy[] = ['tooMany', 'tooLarge', 'tooMuch', 'longPath', 'unopened', 'severalNames', 'unread']

/** The answer's last line where not every file of the spec was read: the command then ends with the exit code of a refusal. */
function notWholeSaid(tree: FactoryTree, limits: FactoryFolderLimits): string[] {
  const many = tree.missed.length
  const [it, each] = many === 1 ? ['it', 'it'] : ['them', 'each']
  if (many === 0) return notWhole(tree).length === 0 ? [] : [`Exit code 4: the folder has more than ${formatCount(limits.names)} names, and the others were not looked at.`]
  if (tree.missed.every((one) => CAN_BE_LEFT_OUT.includes(one.why))) return [`Exit code 4: ${counted(many, 'file')} that the spec names could not be read. Correct ${it}, or leave ${each} out with --leave-out <path>.`]
  return [`Exit code 4: ${many === 1 ? '1 file or folder' : `${formatCount(many)} files or folders`} that the spec names could not be read. Correct ${it}.`]
}

/**
 * What a factory folder holds, a sentence a line: its files and bytes, what the files say of the factory, what
 * the folder holds, what was not read (where something was left), each file and folder of the spec that could
 * not be read, then `after`: what was made of it, or why nothing was; and, where not every file of the spec was
 * read, the exit code that says so.
 * `tree`: the files that were read and what was left; `limits`: the bounds that the folder was looked at with.
 */
export function folderSaid(tree: FactoryTree, factory: Factory, after: readonly string[], limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): string {
  const named = unreadable(tree, factory, limits)
  return [
    `A factory folder: ${counted(tree.files.length, 'file')} read, ${counted(tree.bytes, 'byte')}.`,
    factorySaid(factory, !notWhole(tree).includes('workers')),
    holdsSaid(factoryHolds(tree.files), tree.missed),
    ...(tree.left.length > 0 ? [`Not read: ${tree.left.map((group) => leftSaid(group, limits)).join('; ')}${named.length > 0 ? ':' : '.'}`] : []),
    ...unreadableLines(named),
    ...after,
    ...notWholeSaid(tree, limits),
  ].join('\n')
}

/** The reason that the system gives, as the end of a clause; nothing where it gives none that a person can act on. */
function becauseSaid(because: Because | undefined): string {
  if (because === undefined) return ''
  return because === 'noPermission' ? ': you have no permission there' : because === 'tooLong' ? ': its path is longer than the system takes' : ': its links lead in a circle'
}

/** Why nothing of a factory folder is read: its factory.yaml cannot be, said with the line where there is one. */
export const filesRefusedSaid = (refused: FileRefused): string => `${unreadableSaid({ path: refused.file, line: lineOf(refused), reason: whyUnread(refused) })} Nothing was read.`

/** Why nothing of a factory folder is read: one of its files looks like it holds a secret. The file and the line are named, never the value, and then the way on. */
export function looksSecretSaid({ file, line, looks }: LooksSecret): string {
  const named = nameSaid(file)
  const leaveOut = `the file out: --leave-out ${named}`
  const wayOn = line === null ? `Leave ${leaveOut}` : file === FACTORY_FILE ? 'Take the value out.' : `Take the value out, or leave ${leaveOut}`
  return `${named}${line === null ? ' looks like' : `, line ${line} looks like it holds`} ${looks}. A factory folder holds names of secrets, never a secret. Nothing was read. ${wayOn}`
}

/**
 * The answer's line of a drawing that was made: how many files of the folder it keeps and who gets them with
 * it; then how many it does not keep, where a file that was read has a name that no drawing keeps.
 */
export function keptSaid(files: number, notKept = 0): string {
  const kept = files === 1 ? 'Kept in the drawing: 1 file, as it was read. Whoever gets this drawing gets that file.' : `Kept in the drawing: ${formatCount(files)} files, as they were read. Whoever gets this drawing gets those files.`
  return notKept === 0 ? kept : `${kept} Not kept: ${counted(notKept, 'file')} whose name holds a backslash, a colon or a mark that is not seen.`
}

/** The most files that changed, the most folders and files that move, and the most things that are not written, that the answer names: the rest are counted. */
const MOST_SAID = 8

/** "10 as they were read": how many of several files stand as they were read where some changed. */
const asReadSaid = (same: number): string => (same === 0 ? 'none as they were read' : same === 1 ? '1 as it was read' : `${formatCount(same)} as they were read`)

/**
 * A file that is not written with some of its changed values, or with the new name of a thing. `fault`: what
 * the file then is. `name`: what to do about a name. The new name may be what looks like a secret, so the
 * thing is said by the name that the folder has it under.
 */
function faultSaid(one: Extract<NotWritten, { why: 'looksSecret' | 'tooLarge' }>, fault: string, name: string): string {
  if ('was' in one) return `Not written: the new name of ${nameSaid(one.was)}. With it ${nameSaid(one.file)} ${fault}: ${name}.`
  return `Not written: ${counted(one.values, 'value')} of ${nameSaid(one.file)}. With ${one.values === 1 ? 'it' : 'them'} the file ${fault}: change it in the file.`
}

/** The states and the account ids of a drawing, which no file of a factory folder has a field for: how many shapes say each. */
function noFieldSaid(states: number, accountIds: number): string {
  const of = [states > 0 ? `the state of ${counted(states, 'shape')}` : '', accountIds > 0 ? `the account id of ${counted(accountIds, 'shape')}` : ''].filter((part) => part !== '')
  return `Not written: ${of.join(' and ')}. A factory folder has no place for ${states + accountIds === 1 ? 'it: it stays' : 'them: they stay'} in the drawing.`
}

/** One thing that the drawing says and the folder does not take, with what to do about it. Of a fact its name is said, never its value. */
export function notWrittenSaid(one: NotWritten): string {
  switch (one.why) {
    case 'renamed':
      return `Not written: the name ${nameSaid(one.shape)}. The folder calls it ${nameSaid(one.was)}: rename it there.`
    case 'nameUnfit':
      return `Not written: the name ${nameSaid(one.shape)}. No ${one.holds} can have that name: give the shape another name.`
    case 'nameTaken':
      return `Not written: the name ${nameSaid(one.shape)}. Another ${one.kind === 'foreman' ? 'worker' : one.kind} has that name: give the shape another name.`
    case 'cannotFollow':
      return `Not written: the name ${nameSaid(one.shape)}. ${nameSaid(one.file)} names ${nameSaid(one.was)} in a way that is not changed here: rename it in the folder.`
    case 'unread':
      return `Not written: the name ${nameSaid(one.shape)}. ${nameSaid(one.file)} was not read and may name ${nameSaid(one.was)}: rename it in the folder.`
    case 'shownInPart':
      return `Not written: ${nameSaid(one.fact)} of ${nameSaid(one.shape)}. The drawing shows only a part of that value: change it in ${nameSaid(one.file)}.`
    case 'noKey':
      return `Not written: ${nameSaid(one.fact)} of ${nameSaid(one.shape)}. ${nameSaid(one.file)} has no such key: add it in the file.`
    case 'takenAway':
      return `Not written: ${nameSaid(one.fact)} of ${nameSaid(one.shape)}, which the drawing no longer has. Take it out of ${nameSaid(one.file)}.`
    case 'noPlace':
      return `Not written: ${nameSaid(one.fact)} of ${nameSaid(one.shape)}. A factory folder has no place for it: it stays in the drawing.`
    case 'notOneLine':
      return `Not written: ${nameSaid(one.fact)} of ${nameSaid(one.shape)}. It does not stand on one line in ${nameSaid(one.file)}: change it in the file.`
    case 'looksSecret':
      return faultSaid(one, 'looks like it holds a secret', 'give the shape another name')
    case 'tooLarge':
      return faultSaid(one, 'is larger than a file of a factory folder may be', 'give the shape a shorter name')
    case 'noField':
      return noFieldSaid(one.states, one.accountIds)
    case 'folderTooLarge':
      return 'Not written: any change. With them the folder is larger than a factory folder may be: make the changes in the folder.'
  }
}

/** A line for each of the first `MOST_SAID` things that are not written, then how many more there are. */
export const firstNotWritten = <One>(all: readonly One[], said: (one: One) => string): string[] => [...all.slice(0, MOST_SAID).map(said), ...(all.length > MOST_SAID ? [`Not written: ${formatCount(all.length - MOST_SAID)} more. --json lists each.`] : [])]

/** The shapes and the lines that the drawing has more or less than the folder, counted in one line; nothing where there are none. */
function differsSaid({ newShapes, goneShapes, changedLines }: FolderNow['differs']): string[] {
  const parts = [newShapes > 0 ? counted(newShapes, 'new shape') : '', goneShapes > 0 ? counted(goneShapes, 'deleted shape') : '', changedLines > 0 ? counted(changedLines, 'changed line') : ''].filter((part) => part !== '')
  if (parts.length === 0) return []
  const last = parts.pop()
  return [`Not written: ${parts.length === 0 ? last : `${parts.join(', ')} and ${last}`}. Make those changes in the folder.`]
}

/** Paths one by one, the first `MOST_SAID` of them, then how many more there are. */
export const pathsSaid = (paths: readonly string[]): string => several(paths.slice(0, MOST_SAID), paths.length)

/** The second names that a cut write left beside whole files, each with its file, and that the person may remove them: nothing is. */
function leftoverSaid(leftover: NonNullable<FolderWritten['leftover']>): string {
  const [names, it, stays] = leftover.length === 1 ? ['Second name', 'it', 'the file stays'] : ['Second names', 'them', 'the files stay']
  const each = leftover.slice(0, MOST_SAID).map(({ file, name }) => `${nameSaid(name)} of ${nameSaid(file)}`)
  return `${names} that a write leaves where it is cut: ${andMore(each, leftover.length)}. Nothing is deleted: you may remove ${it}, and ${stays} whole.`
}

/** Why a file cannot be written to every disk, as the words after its path. */
export function unwritableSaid(one: Unwritable): string {
  switch (one.why) {
    case 'device':
      return 'a name that Windows keeps for a device'
    case 'ending':
      return 'a name that ends with a dot or a blank'
    case 'signs':
      return 'a sign that Windows takes in no name'
    case 'long':
      return 'a name that is longer than the app writes'
    case 'unseen':
      return 'a mark that is not seen'
    case 'oneOnADisk':
      return `one name with ${nameSaid(one.with ?? '')} on a disk that tells no capitals apart`
    case 'twice':
      return 'its path stands twice'
    case 'notKept':
      return 'not a path of a factory folder'
    case 'deep':
      return `more than ${formatCount(FACTORY_FOLDER_LIMITS.depth)} folders deep: a factory folder is not read that deep`
  }
}

/** What stands in the way of a file or a folder, as the words after its path. */
const IN_THE_WAY: Record<InTheWay, string> = {
  link: 'is a link, and no link is followed or written over',
  folder: 'is a folder where a file belongs',
  notAFolder: 'is not a folder, and a folder belongs there',
  notAFile: 'is not a plain file',
  unread: 'could not be read',
}

/** The most files that cannot be written to every disk that a refusal names: each comes with its reason. */
const MOST_UNWRITABLE = 3

/** Why nothing was written, without the words that lead every refusal. `folder`: the folder as a sentence names it. */
function whyNothingWritten(folder: string, refusal: FolderRefused): string {
  switch (refusal.refused) {
    case 'names':
      return `${andMore(refusal.unwritable.slice(0, MOST_UNWRITABLE).map((one) => `${nameSaid(one.path)} (${unwritableSaid(one)})`), refusal.unwritable.length)} cannot be written to every disk. Give the shape another name in the drawing.`
    case 'differ':
      return refusal.differ.length === 1
        ? `1 file in ${folder} differs from what would be written: ${pathsSaid(refusal.differ)}. Add --replace to write over it.`
        : `${formatCount(refusal.differ.length)} files in ${folder} differ from what would be written: ${pathsSaid(refusal.differ)}. Add --replace to write over them.`
    case 'inTheWay': {
      const [first] = refusal.inTheWay
      const others = refusal.inTheWay.length - 1
      return `${nameSaid(first.path)} in ${folder} ${IN_THE_WAY[first.is]}${others === 0 ? '' : `; so it is with ${counted(others, 'other name')} there`}. Move it away, or give another folder.`
    }
    case 'folder': {
      const [what, because] = refusal.why.split(':') as [Exclude<typeof refusal.why, `${string}:${string}`>, Because | undefined]
      switch (what) {
        case 'link':
          return `${folder} is a link, and a factory folder is not written through a link. Give the folder itself.`
        case 'notAFolder':
          return `${folder} is not a folder. --out names the folder that the files are written into.`
        case 'otherThings':
          return `${folder} holds other things and no ${FACTORY_FILE}. Give a new or an empty folder, or the folder of this factory; or add --replace to write into it as it is.`
        case 'notEmpty':
          return `${folder} is not empty. A factory drawn by hand is written into a new or an empty folder: nothing is written over.`
        case 'unseen':
          return `${folder} could not be looked at${becauseSaid(because)}.`
        case 'unlisted':
          return `${folder} could not be listed${becauseSaid(because)}.`
        case 'changed':
          return `${folder} changed while it was looked at. Try again when nothing else is changing the folder.`
      }
    }
  }
}

/** Why files of a drawing are in no folder that is written from it, as the words after them. */
function leftOutWhySaid(why: LeftOutWhy, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): string {
  switch (why) {
    case 'notKept':
      return 'with no path of a factory folder'
    case 'files':
      return `past the ${formatCount(limits.files)} files that a factory folder may have`
    case 'bytes':
      return `past the bytes that a factory folder may have (${formatCount(limits.fileBytes)} in a file, ${formatCount(limits.bytes)} in all)`
    case 'program':
      return 'marked as a program where none may stand'
    case 'twice':
      return 'under a path that stands already'
    case 'noBytes':
      return 'with bytes that are not written as "text" or "base64"'
  }
}

/** What a drawing keeps of the factory folder that it was made from: the dry run of writing the folder again, and the writing. */
export const KEPT_FOLDER = {
  /** The option that asks for it. */
  what: 'open-factory',
  /** `changed`: how many of the files differ from what was read. */
  said: (name: string | undefined, files: number, changed = 0): string => {
    const asRead = changed === 0 ? (files === 1 ? '1 file, as it was read.' : `${formatCount(files)} files, all as they were read.`) : files === 1 ? '1 file, not as it was read.' : `${formatCount(files)} files, ${asReadSaid(files - changed)}.`
    return `The factory folder of ${name === undefined ? 'a factory with no name' : show(name)}: ${asRead}`
  },
  /**
   * The folder as the drawing says it now, a sentence a line: how many files stand as they were read, the files
   * that changed, each folder and file that moves with the new name of its shape, then what is not written. A
   * file that only moves counts as read: its bytes are. A drawing in which nothing was changed says the first
   * line alone.
   */
  now: ({ name, files, changed, moved, notWritten, differs }: FolderNow): string =>
    [
      KEPT_FOLDER.said(name, files.length, changed.length),
      ...(changed.length === 0 ? [] : [`Changed: ${andMore(changed.slice(0, MOST_SAID).map(({ path, values }) => `${nameSaid(path)} (${counted(values, 'value')})`), changed.length)}.`]),
      ...(moved.length === 0 ? [] : [`Moved: ${andMore(moved.slice(0, MOST_SAID).map(({ from, to }) => `${nameSaid(from)} -> ${nameSaid(to)}`), moved.length)}.`]),
      ...firstNotWritten(notWritten, notWrittenSaid),
      ...differsSaid(differs),
    ].join('\n'),
  /** A line for each reason for which files of the drawing as it was written are in no folder written from it: how many, and the first of them by name. */
  leftOut: (left: readonly LeftOutFor[]): string[] => left.map(({ why, files, first }) => `Left out: ${counted(files, 'file')} of the drawing ${leftOutWhySaid(why)}${first.length === 0 ? '' : `: ${several(first, files)}`}.`),
  /** Why nothing is written of a drawing whose factory.yaml is left out. */
  factoryFileLeftOut: (why: LeftOutWhy): string => `Nothing was written: ${FACTORY_FILE} of the drawing is left out (${leftOutWhySaid(why)}), and a factory folder is not written without it.`,
  /** What the dry run says of a drawing whose kept files hold no factory.yaml. */
  noFactoryFile: `The drawing keeps no ${FACTORY_FILE}: a factory folder is not written without it.`,
  /** Why nothing is written of such a drawing. */
  refusedWithoutFactoryFile: `Nothing was written: the drawing keeps no ${FACTORY_FILE}, and a factory folder is not written without it.`,
  none: (command: string): string => `This drawing holds no factory folder. Draw one with: ${command} new --from-open-factory <folder>`,
  /**
   * The lines of a write, under what `now` says: the files that are new, those that were written over, how many
   * stood already, what still stands under an old name, and the programs. `folder`: the folder as a sentence
   * names it. Where nothing needed writing, one sentence says so in the place of the first three.
   */
  wrote: (folder: string, { made, replaced, unchanged, programs, stays, leftover = [] }: FolderWritten): string =>
    [
      ...(made.length + replaced.length === 0 ? [`Nothing needed writing: every file is already in ${folder} with the same bytes.`] : []),
      ...(made.length === 0 ? [] : [`Wrote ${counted(made.length, 'file')} to ${folder}: ${pathsSaid(made)}.`]),
      ...(replaced.length === 0 ? [] : [`Written over${made.length === 0 ? ` in ${folder}` : ''}: ${pathsSaid(replaced)}.`]),
      ...(unchanged.length === 0 || made.length + replaced.length === 0 ? [] : [`Already there with the same bytes: ${counted(unchanged.length, 'file')}.`]),
      ...(stays.length === 0 ? [] : [`Still there under ${stays.length === 1 ? 'its old name' : 'their old names'}: ${pathsSaid(stays)}. Nothing is deleted: remove ${stays.length === 1 ? 'it' : 'them'} yourself if the factory should not have both.`]),
      ...(leftover.length === 0 ? [] : [leftoverSaid(leftover)]),
      ...(programs.length === 0 ? [] : [`Made so that it can be run: ${pathsSaid(programs)}.`]),
    ].join('\n'),
  /** The folder of a write as its line names it where a link above it leads elsewhere. `folder`, `real`: the folder as it was typed and the folder that the files stand in, each as a sentence names it. */
  through: (folder: string, real: string): string => `${folder} (a link on the way leads to ${real})`,
  /** Why nothing at all was written. `folder`: the folder as a sentence names it. */
  refused: (folder: string, refusal: FolderRefused): string => `Nothing was written: ${whyNothingWritten(folder, refusal)}`,
  /**
   * A write that ended on the way: the file at which it ended and why, what was written before it, how many
   * files were not, and what to do. `reason`: what the system said, where it refused the write. `wayOn`: what to
   * do where the same command again does not write the rest.
   */
  stopped: (folder: string, { at, written, left, leftBehind }: Omit<WriteStopped['stopped'], 'error'>, reason?: string, wayOn?: string): string => {
    if (at === '') return `The folder ${folder} could not be made: ${reason}. Nothing was written.`
    return [
      `Stopped at ${nameSaid(at)}: ${reason ?? `${folder} changed while it was written`}.`,
      `Written before it: ${written.length === 0 ? 'nothing' : pathsSaid(written)}.`,
      `Not written: ${counted(left, 'file')}.`,
      ...(leftBehind === undefined ? [] : [`Left in the folder: ${nameSaid(leftBehind)}, a file of this command that could not be taken away. Remove it yourself.`]),
      wayOn ?? (reason === undefined ? 'Run the same command again when nothing else is changing the folder.' : 'The same command again writes the rest.'),
    ].join(' ')
  },
  dryRunOnly: '--what open-factory needs --dry-run, which lists the files and writes nothing, or --out <folder>, which writes them.',
  dryRunAlone: '--dry-run goes with --what open-factory.',
  nothingElse: (option: string): string => `${option} does not go with --what open-factory --dry-run: nothing is written.`,
  replaceAlone: '--replace goes with --what open-factory --out <folder>: it writes over the files there that differ.',
  noFormat: '--format does not go with --what open-factory: each file of the folder is written as the drawing keeps it.',
  outIsAFolder: '--out names a folder here: the files of the factory folder are written into it.',
  outIsEmpty: '--out needs a folder here, and a name that is empty or all blanks is none: give --out . for the folder that the command runs in.',
} as const

/** Why a listing is not looked at. `folder`: the folder as a sentence names it. */
export function refusedSaid(refused: TreeRefused, folder: string, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): string {
  switch (refused.refused) {
    case 'noFactoryFile':
    // factory.yaml is asked for by its own name before the folder is listed, so a listing that was cut has none either.
    case 'factoryFileNotMet':
      return `There is no ${FACTORY_FILE} in ${folder}. A factory folder has that file at its top.`
    case 'factoryFileIsALink':
      return `${FACTORY_FILE} in ${folder} is a link, and a link is not followed. Nothing was read.`
    case 'factoryFileIsNoFile':
      return `${FACTORY_FILE} in ${folder} is not a file. Nothing was read.`
    case 'factoryFileUnseen':
      return `${FACTORY_FILE} in ${folder} could not be looked at. Nothing was read.`
    case 'factoryFileUnopened':
      return `${FACTORY_FILE} in ${folder} could not be opened${becauseSaid(refused.because)}. Nothing was read.`
    case 'factoryFileHasNames':
      return `${FACTORY_FILE} in ${folder} has more than one name (a hard link), and such a file is not read. Nothing was read.${besideSaid(refused.leftover)}`
    case 'factoryFileTooLarge':
      return `${FACTORY_FILE} in ${folder} has ${formatCount(refused.bytes)} bytes, and a file of more than ${formatCount(limits.fileBytes)} bytes is not read. Nothing was read.`
    case 'nothingLeftOut':
      return `${nameSaid(refused.path)} is not a file that is read, so --leave-out has nothing to leave out. Give the path of one file from the top of the folder, such as workers/reviewer/worker.md.`
  }
}

/** Why a folder was not listed at all, with the system's reason where it gave one. `folder`: the folder as a sentence names it. */
export function notListedSaid(why: NotListed, folder: string): string {
  const [what, because] = why.split(':') as [Exclude<NotListed, `${string}:${string}`>, Because | undefined]
  switch (what) {
    case 'missing':
      return `There is no folder at ${folder}.`
    case 'unseen':
      return `${folder} could not be looked at${becauseSaid(because)}. Nothing was read.`
    case 'link':
      return `${folder} is a link, and a link is not followed. Give the folder itself.`
    case 'notAFolder':
      return `${folder} is not a folder. --from-open-factory takes the folder that holds ${FACTORY_FILE}.`
    case 'unlisted':
      return `The folder ${folder} could not be listed${becauseSaid(because)}.`
    case 'changed':
      return `${folder} changed while it was looked at. Nothing was read. Try again when nothing else is changing the folder.`
  }
}

/** What the command line says where its options do not go together. */
export const USAGE = {
  dryRunAlone: '--dry-run goes with --from-open-factory <folder>, --from-drawio <file> or --from <file>: it says what was read and makes nothing.',
  leaveOutAlone: '--leave-out goes with --from-open-factory <folder>: it names a file of the factory folder to leave unread.',
  /** `one`, `other`: the two options that were given, each of which names what a new diagram is made from. */
  twoSources: (one: string, other: string): string => `Give either ${one} or ${other}, not both.`,
  noFolder: `--from-open-factory needs a folder: the one that holds ${FACTORY_FILE}.`,
  noDrawioFile: '--from-drawio needs a file: a draw.io file.',
  factoryFileLeftOut: `${FACTORY_FILE} cannot be left out: nothing of a factory folder is read without it.`,
  /** `what`: what asks for a diagram to be made or named, such as --file or "A diagram's name". */
  makesNothing: (what: string): string => `${what} does not go with --dry-run: it makes nothing.`,
} as const
