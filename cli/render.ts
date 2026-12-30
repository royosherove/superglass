import { rmSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { diagramFile, Exporter, isExportFormat, startServer } from '../server'
import type { ExportedFile, ExportRequestOptions, RunningServer } from '../server'
import type { SheetPainter } from '../server/sheet'
import { createDocument } from '../src/model/defaults'
import { allNodes } from '../src/model/diagrams'
import { isLinkedDiagramShape, placeOfLink } from '../src/model/linkedDiagram'
import type { ArchDocument } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { appDir } from './paths'

/**
 * Exporting a document that is not in a running server's workspace: a file, or a workspace folder nobody is
 * serving.
 *
 * JSON, SVG and PowerPoint are made right here. Everything else is rendered by the web app in headless
 * Chromium, which needs the app served somewhere: a server is started on a free port for the exports of one
 * command and stopped again. It needs the built app (`npm run build`) and Chromium (`doctor` gives the line that
 * adds it); the exporter says which is missing.
 */

/** The name of the diagram of an id where the drawing comes from; undefined where none lies there. */
export type NameOfDiagram = (id: string) => Promise<string | undefined>

/** The names of the diagrams that lie where a drawing comes from, and which folder that is: its brands have the fonts of the files. */
export interface NamesOfFolder {
  folder: string
  nameOf: NameOfDiagram
}

/**
 * The exports of one command. One server draws them, started when the first needs it. It knows the names of one
 * folder: for a drawing of another it is ended, once what it draws is done, and another is started.
 */
export interface LocalExports {
  /** `names`: of the diagrams that a shape of the drawing links to, so that its picture says them. */
  export: (document: ArchDocument, format: string, options?: ExportRequestOptions, names?: NamesOfFolder) => Promise<ExportedFile>
  /** What puts pictures together to one, on the server that stands when it is asked to. */
  painter: SheetPainter
  /** Stops the server, with the browsers it started, and takes its folder away. */
  close: () => Promise<void>
}

/** The ids of the diagrams of its own workspace that a drawing links to, on every level. */
function linkedIds(document: ArchDocument): Set<string> {
  const ids = new Set<string>()
  for (const { node } of allNodes(document)) {
    if (!isLinkedDiagramShape(node) || node.linkedDiagram === undefined) continue
    const place = placeOfLink(node.linkedDiagram)
    if (place.kind === 'file' && place.id !== undefined) ids.add(place.id)
  }
  return ids
}

/** A server for the exports of this process alone, in a folder of its own. */
interface Drawing {
  running: RunningServer
  /** Lays the name of each diagram that the drawing links to where the app's page asks for names. */
  namesLaid: (document: ArchDocument, nameOf: NameOfDiagram) => Promise<void>
  close: () => Promise<void>
}

async function drawingServer(stopsHeard: boolean, fontsOf: () => string | undefined): Promise<Drawing> {
  // The server's workspace is a folder of these exports' own: made for this user alone, under a name that nobody
  // can lay beforehand, so the server reads nothing that another account put in the system's temporary folder.
  // A drawing is handed to the exporter and never written there; what is laid is the name of a diagram that a
  // shape links to, in a file that holds that name and no more. The folder goes when the exports have ended, and
  // where the command is ended before them.
  const dir = await mkdtemp(path.join(tmpdir(), `${TECH.temporary.written}-render-`))
  const takenAway = (): void => {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // The system keeps it: nothing of a drawing is in it.
    }
  }
  process.once('exit', takenAway)
  const ended = (): void => {
    process.off('exit', takenAway)
    takenAway()
  }
  const laid = new Map<string, Promise<void>>()
  const lay = async (id: string, nameOf: NameOfDiagram): Promise<void> => {
    const name = await nameOf(id)
    if (name === undefined) return
    // A disk that takes no such file: the picture then says that the link was not found, and is made all the same.
    await writeFile(diagramFile(dir, id), serializeDocument(createDocument(name)), { flag: 'wx' }).catch(() => undefined)
  }
  try {
    // An export asks no agent for anything, so its server is started with none: while it runs, no other program
    // of this computer can have an agent started through this server.
    const running = await startServer({ port: 0, dir, watch: false, appDir: appDir(), agents: false, stopsHeard, fontsOf })
    return {
      running,
      namesLaid: async (document, nameOf) => {
        for (const id of linkedIds(document)) {
          if (!laid.has(id)) laid.set(id, lay(id, nameOf))
          await laid.get(id)
        }
      },
      close: () => running.close().finally(ended),
    }
  } catch (error) {
    ended()
    throw error
  }
}

/** The server that stands, the folder whose names it knows (none yet: undefined), and what it is drawing. */
interface Standing {
  drawing: Promise<Drawing>
  folder: string | undefined
  under: Set<Promise<unknown>>
}

/** `stopsHeard`: the command hears a stop itself, and a browser is not to end it before a file is written whole. */
export function localExports({ stopsHeard = false } = {}): LocalExports {
  let standing: Standing | undefined
  /** Exports take their server one after the other, in the order they were asked; what each draws is not waited for here. */
  let line: Promise<unknown> = Promise.resolve()
  const standingFor = async (folder: string | undefined): Promise<Standing> => {
    if (standing !== undefined && folder !== undefined && standing.folder !== undefined && standing.folder !== folder) {
      const { drawing, under } = standing
      await Promise.allSettled(under)
      standing = undefined
      await drawing.then((other) => other.close(), () => undefined)
    }
    standing ??= { drawing: drawingServer(stopsHeard, () => standing?.folder), folder, under: new Set() }
    standing.folder ??= folder
    return standing
  }
  const onServer = async <Made>(folder: string | undefined, work: (drawing: Drawing) => Promise<Made>): Promise<Made> => {
    const begun = line.then(async () => {
      const { drawing, under } = await standingFor(folder)
      const made = drawing.then(work)
      const ended = (): boolean => under.delete(made)
      under.add(made)
      made.then(ended, ended)
      return { made }
    })
    line = begun.catch(() => undefined)
    return (await begun).made
  }
  return {
    export: async (document, format, options = {}, names) => {
      if (!isExportFormat(format) || !Exporter.needsBrowser(format, options) || options.what === 'recording') {
        // An unknown format is refused by the exporter itself, with the list of the ones there are; and so is a kept
        // recording, the list of them and a film of one alike: a server keeps them, and no server is started for one.
        return new Exporter({ appUrl: () => null, alone: true, fontsOf: () => names?.folder }).export(document, format, options)
      }
      return onServer(names?.folder, async ({ running, namesLaid }) => {
        if (names) await namesLaid(document, names.nameOf)
        return running.exporter.export(document, format, options)
      })
    },
    painter: { inBlankPage: (work, job) => onServer(undefined, ({ running }) => running.exporter.inBlankPage(work, job)) },
    close: async () => {
      const last = await standing?.drawing.catch(() => undefined)
      await last?.close()
    },
  }
}

/** One export by itself. */
export async function exportLocally(document: ArchDocument, format: string, options: ExportRequestOptions = {}, names?: NamesOfFolder): Promise<ExportedFile> {
  const exports = localExports()
  try {
    return await exports.export(document, format, options, names)
  } finally {
    await exports.close()
  }
}
