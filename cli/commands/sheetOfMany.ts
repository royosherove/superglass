import { stat } from 'node:fs/promises'
import path from 'node:path'
import { makeSheet, readSheetOptions, SHEET_CELLS_AT_MOST, SHEET_OPTIONS, viewsSaid } from '../../server'
import type { CellAsked, ExportRequestOptions, Sheet, SheetOptions } from '../../server'
import { flag, text } from '../args'
import type { Parsed } from '../args'
import type { Context, Outcome } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import type { ExitCode } from '../errors'
import { fileExists, writeOutput } from '../files'
import { refuseTooMany } from '../filesOfMany'
import { bytes as size, plural } from '../format'
import { commandName } from '../host/installed'
import { diagramsAsked, labelsSaid, oneByOne, placeTyped, setIn } from '../many'
import type { Item, Ran } from '../many'
import { LONGEST_PATH, pathInMarks, pathSaid } from '../pathSaid'
import { flattenToRoot, diagramAsDocument } from '../../src/model/diagrams'
import { localExports } from '../render'
import type { LocalExports } from '../render'
import { saidOfSeveral } from '../saidOfSeveral'
import { toCopy } from '../toCopy'
import { expandHome, listsThem } from '../where'
import { diagramsOfRun, heardStop } from './outputOfMany'
import type { DiagramOfRun } from './outputOfMany'

/**
 * `screenshot --sheet`: one picture of several diagrams, a cell for each with its name and its id under it, and
 * more of them where there are more diagrams than one holds. A running server draws the diagrams that it has; for
 * any other the server of this command alone does. The runner has one item for each sheet.
 */

export const SHEET_OPTION = { sheet: { type: 'boolean' } } as const

/** The status that a failure of the command line stands for in a cell, as the server would answer it. */
const STATUS_OF: Readonly<Record<ExitCode, number>> = {
  [EXIT.ok]: 500,
  [EXIT.failed]: 500,
  [EXIT.usage]: 400,
  [EXIT.notFound]: 404,
  [EXIT.refused]: 400,
  [EXIT.unavailable]: 503,
}

const exitOf = (status: number): ExitCode => toCliError(Object.assign(new Error(), { status })).exit

/** Refuses what shows a part of a drawing or gives a picture a size. `flagOf`: an option as a person types it. */
function refuseOtherOptions(args: Parsed, options: ExportRequestOptions, flagOf: (key: string) => string): void {
  const typed = [...Object.keys(options), ...(text(args, 'height') === undefined ? [] : ['height'])]
  const other = typed.find((key) => !SHEET_OPTIONS.some((option) => option === key))
  if (other !== undefined) throw new UsageError(`--sheet shows whole diagrams, each at one size: leave ${flagOf(other)} out.`)
}

/** The file that --out names for the sheet. */
async function fileAsked({ io }: Context, args: Parsed): Promise<string> {
  const say = 'Say where the picture goes: --sheet --out <file.png>.'
  const out = text(args, 'out')
  if (out === undefined || out.trim() === '') throw new UsageError(say)
  if (!/[^/\\]\.png$/i.test(out)) throw new UsageError(`${say} Got ${pathInMarks(out)}.`)
  const file = path.resolve(io.cwd, expandHome(out, io.home))
  if (await stat(file).then((there) => there.isDirectory(), () => false)) throw new UsageError(`${say} ${pathInMarks(out)} is a folder.`)
  return file
}

/** `all.png`, then `all-2.png`: the file of a sheet, counted from 0. */
function fileOfSheet(file: string, at: number): string {
  const { dir, name, ext } = path.parse(file)
  return at === 0 ? file : path.join(dir, `${name}-${at + 1}${ext}`)
}

/** One sheet of these diagrams: from the server that has them, else from drawings that are read here. */
async function drawnSheet({ globals }: Context, cells: readonly DiagramOfRun[], options: SheetOptions, by: LocalExports): Promise<Sheet> {
  const server = cells.flatMap(({ of }) => (of instanceof CliError ? [] : [of.handle])).find(({ sheet }) => sheet !== undefined)
  // One that could not be read is asked for by its id: it fails there too, and keeps its place.
  const ids = cells.map(({ of, named }) => (of instanceof CliError ? named.id : of.handle.sheet === undefined ? undefined : (of.handle.id() ?? undefined)))
  if (server?.sheet !== undefined && ids.every((id) => id !== undefined)) {
    return server.sheet(cells.map(({ of }, at) => ({ id: ids[at]!, ...(of instanceof CliError || of.inside === null ? {} : { diagram: of.inside.id }) })), options)
  }
  const asked = cells.map(({ drawing, of }): CellAsked => ({
    id: drawing,
    find: async () => {
      if (of instanceof CliError) throw of
      const { handle, inside } = of
      const root = flattenToRoot((await handle.read()).document)
      return {
        diagram: inside?.id ?? null,
        name: inside?.name ?? root.name,
        document: (inside === null ? null : diagramAsDocument(root, inside.id)) ?? root,
        picture: (ofCell) => handle.export('png', inside === null ? ofCell : { ...ofCell, diagram: inside.id }, by),
      }
    },
  }))
  const said = (error: unknown): { error: string; status: number } => {
    const failure = toCliError(error)
    // The way on is for whoever types: a picture is handed on, and its lines would carry the name of a folder here.
    return { error: failure.message.replace(` ${listsThem(globals)}`, ''), status: STATUS_OF[failure.exit] }
  }
  return makeSheet(by.painter, asked, options, { said })
}

/** The command that takes one of these diagrams by itself, as large as a screenshot is. */
function oneWhole({ globals }: Context, { named }: DiagramOfRun, { mode, view }: SheetOptions): string {
  const drawing = toCopy(named.id ?? named.file, '<the diagram>', LONGEST_PATH)
  const inside = named.level === undefined ? '' : ` --in ${toCopy(named.level, '<its id>')}`
  return `${commandName()} screenshot ${drawing}${inside}${mode === '2d' ? ' --view 2d' : ''}${view === undefined ? '' : ` --camera ${toCopy(view, '<the camera>')}`}${placeTyped(globals)} --out one.png`
}

export async function sheetOfMany(ctx: Context, args: Parsed, typed: ExportRequestOptions, flagOf: (key: string) => string, inFlags: (sentence: string) => string): Promise<Outcome> {
  refuseOtherOptions(args, typed, flagOf)
  // A value that no picture takes is refused before a diagram is read.
  const options = readSheetOptions(typed)
  const file = await fileAsked(ctx, args)
  const asked = await diagramsAsked(ctx, args)
  refuseTooMany(asked.length, 'diagrams')
  const diagrams = await diagramsOfRun(asked, flag(args, 'every-level') === true)
  refuseTooMany(diagrams.length, 'diagrams')
  const failures = diagrams.flatMap(({ label, of }) => (of instanceof CliError ? [{ label, of }] : []))
  if (failures.length === diagrams.length) throw new CliError(`${failures[0].label}: ${failures[0].of.message}`, failures[0].of.exit)

  const by = localExports({ stopsHeard: true })
  const stop = heardStop()
  const notDrawn: string[] = []
  let first: DiagramOfRun | undefined
  const sheets = Array.from({ length: Math.ceil(diagrams.length / SHEET_CELLS_AT_MOST) }, (_, at) => diagrams.slice(at * SHEET_CELLS_AT_MOST, (at + 1) * SHEET_CELLS_AT_MOST))
  const items = sheets.map((cells, at): Item => {
    const out = fileOfSheet(file, at)
    return {
      label: pathSaid(path.basename(out)),
      named: { sheet: path.basename(out) },
      run: () => stop.during(async ({ mayWrite }) => {
        const sheet = await drawnSheet(ctx, cells, options, by)
        await mayWrite()
        // The person typed the name of the first alone: whatever stood at any of them is named.
        const replaced = await fileExists(out)
        const target = await writeOutput(out, sheet.bytes)
        const lines: string[] = []
        let exit: ExitCode = EXIT.ok
        const json = sheet.cells.map((cell, place) => {
          const { label, named } = cells[place]
          if (cell.ok) {
            first ??= cells[place]
            return { ...named, ...(cell.name === undefined ? {} : { name: cell.name }), ok: true, ...(cell.seenFrom === undefined ? {} : { seenFrom: cell.seenFrom }), ...(cell.said === undefined ? {} : { said: cell.said.map(inFlags) }) }
          }
          const its = exitOf(cell.status)
          if (exit === EXIT.ok) exit = its
          notDrawn.push(label)
          lines.push(`${label}: not drawn: ${setIn(cell.error)}`)
          return { ...named, ok: false, error: cell.error, exit: its }
        })
        lines.push(...viewsSaid(sheet.cells.map((cell, place) => ({ label: cells[place].label, ...(cell.ok ? { seenFrom: cell.seenFrom } : {}) }))))
        lines.push(...saidOfSeveral(sheet.cells.flatMap((cell, place) => (cell.ok ? [{ label: cells[place].label, said: (cell.said ?? []).map(inFlags) }] : []))))
        const [from, to] = [cells[0].label, cells[cells.length - 1].label]
        return {
          json: { out: target, bytes: sheet.bytes.byteLength, width: sheet.width, height: sheet.height, ...(replaced ? { replaced } : {}), cells: json },
          text: [`Wrote ${pathSaid(target)} (${plural(cells.length, 'diagram')}${cells.length > 1 ? `, from ${from} to ${to}` : ''}; ${size(sheet.bytes.byteLength)})${replaced ? ', in the place of the file that was there' : ''}`, ...lines].join('\n'),
          exit,
        }
      }),
    }
  })

  const end = ({ of, done, failed, notTried, stopped }: Ran): string =>
    [
      `Wrote ${done} of ${plural(of, 'picture')} of ${plural(diagrams.length, 'diagram')}.`,
      ...(failed.length > 0 ? [`Not done: ${labelsSaid(failed)}.`] : []),
      ...(notTried > 0 ? [stopped ? `Stopped with ${notTried} left.` : `${notTried} not made.`] : []),
      ...(notDrawn.length > 0 ? [`Not drawn: ${labelsSaid(notDrawn)}.`] : []),
      ...(first === undefined ? [] : [`To read one whole: ${oneWhole(ctx, first, options)}`]),
    ].join(' ')
  try {
    return await oneByOne(ctx, items, end, { stop: stop.signal, clock: () => performance.now() })
  } finally {
    stop.noLonger()
    // After a stop nobody waits: the browsers and the folder of the server go as the process ends.
    if (stop.heard()) void by.close()
    else await by.close()
  }
}
