import { saidAlone } from '../drop/words'
import { fileEndsRead } from '../model/fileEnds'
import type { FactoryRun } from '../model/types'
import { parseRun, RUN_LIMITS, RunError, serializeRun } from '../model/validate'
import { NAME } from '../name.mjs'
import { RUN_FILE_EXTENSION, runFileNameFor } from './fileName'
import { download, downloadSaid, pickFile, pickSaveLocation, writeFile } from './files'
import type { FileSort, PickedFile } from './files'
import { notify, reason } from './notify'

/**
 * A run as a file of its own (`.superglass-run.json`): the record the engine worked out (`FactoryRun`), written so
 * that it can be laid over the same drawing later, or compared, or read by something else. It is not part of
 * the diagram and saving it changes nothing about the diagram.
 *
 * A run is a record of what happened, so it is never repaired: a file is opened exactly as it was written or
 * refused, with a sentence that says why (`parseRun` in model/validate.ts).
 */

const RUN_FILES: FileSort = {
  id: 'arch3d-run',
  types: [{ description: `${NAME.display} run`, accept: { 'application/json': ['.json'] } }],
  accept: `.json,${RUN_FILE_EXTENSION},application/json`,
}

/**
 * Saves a run as `<scenario name>.superglass-run.json`: to a place the person picks where the browser has such a
 * dialog, else as a download. Reports the outcome in a toast.
 *
 * What is written is read back before it leaves: a run that would not open again is not saved, and the toast
 * says what is wrong with it.
 *
 * @returns true when the run is in a file now
 */
export async function saveRunToFile(run: FactoryRun): Promise<boolean> {
  let text: string
  let spans = 0
  try {
    spans = Array.isArray(run.spans) ? run.spans.length : 0
    text = serializeRun(run)
  } catch (error) {
    // More text than the browser can hold in one piece: the same news as a file past the limit.
    notify(error instanceof RangeError ? tooLong(spans) : `The run could not be saved. ${reason(error)}`, 'error')
    return false
  }
  if (text.length > RUN_LIMITS.text) {
    notify(tooLong(spans, text.length), 'error')
    return false
  }
  try {
    parseRun(text)
  } catch (error) {
    notify(`The run could not be saved. ${reason(error)}`, 'error')
    return false
  }
  const fileName = runFileNameFor(run.scenario.name)

  const picked = await pickSaveLocation(fileName, RUN_FILES)
  if (picked === 'cancelled') return false
  if (picked) {
    const written = await writeFile(picked, text)
    if (written === 'ok') {
      notify(`Saved ${saidAlone(picked.name, 'the file')}.`, 'success')
      return true
    }
    if (written === 'refused') {
      notify(`${saidAlone(picked.name, 'The file')} was not changed. Save the run again to choose where it goes.`)
      return false
    }
    // The record must end up somewhere.
    download(fileName, text)
    notify(`${saidAlone(picked.name, 'The file')} could not be written, so the run was downloaded as ${downloadSaid(fileName)} instead.`)
    return true
  }
  download(fileName, text)
  notify(`Downloaded ${downloadSaid(fileName)}.`, 'success')
  return true
}

/** A million of something, in round figures: "354 million". */
function millions(n: number): string {
  return `${Math.max(1, Math.round(n / 1_000_000)).toLocaleString('en-US')} million`
}

/**
 * The toast for a run whose file would be longer than a run file may be: how long it would be, and how much of
 * this run would fit. `spans`: the stretches of time the run has; `length`: the characters of its file, when
 * the text could be made at all.
 */
function tooLong(spans: number, length?: number): string {
  const size = length === undefined ? '' : `, ${millions(length)} characters,`
  // What fits follows from this run's own stretches of time: the same kind of run, shorter.
  const fits =
    length !== undefined && spans > 0
      ? ` About ${Math.floor((spans * RUN_LIMITS.text) / length).toLocaleString('en-US')} of its ${spans.toLocaleString('en-US')} stretches of time would fit.`
      : ''
  return `This run is too long to be saved: its file${size} would be more than the ${millions(RUN_LIMITS.text)} characters a run file may be.${fits} Run a shorter scenario, or one with less work in it.`
}

/** The toast for a file that could not be opened as a run: what the file is, and what to do about it. */
function notOpened(fileName: string, error: unknown): string {
  const couldNot = `Could not open ${saidAlone(fileName, 'the file')}. ${reason(error)}`
  if (!(error instanceof RunError)) return couldNot
  const name = saidAlone(fileName, 'This file')
  const instead = `Open a file saved with Save run (its name ends in ${fileEndsRead('run').join(' or ')}).`
  if (error.kind === 'empty') return `${name} is empty, so there is no run in it. ${instead}`
  if (error.kind === 'not-json') return `${name} is not a run of ${NAME.withArticle} diagram. ${instead}`
  // A diagram picked by mistake, a newer format, a record that does not hold together: the parser's own sentence says it.
  return couldNot
}

/**
 * Opens a run from a file: the given one, or one the person picks.
 * Never rejects, and never returns half a run: a file that is not a sound record of a run is reported in a
 * toast, and the answer is null. What the caller does with the run (show it, compare it) is the caller's to say.
 */
export async function openRunFromFile(file?: File): Promise<FactoryRun | null> {
  let picked: PickedFile | null
  try {
    picked = file ? { file, handle: null } : await pickFile(RUN_FILES)
  } catch (error) {
    notify(`The file could not be opened. ${reason(error)}`, 'error')
    return null
  }
  if (!picked) return null

  const { name } = picked.file
  try {
    if (picked.file.size > RUN_LIMITS.text) throw new RunError(`This is too large to be a run of ${NAME.withArticle} diagram.`, 'too-large')
    return parseRun(await picked.file.text())
  } catch (error) {
    if (error instanceof RunError) console.warn(`${NAME.display} could not open ${name}: ${reason(error)}`)
    notify(notOpened(name, error), 'error')
    return null
  }
}
