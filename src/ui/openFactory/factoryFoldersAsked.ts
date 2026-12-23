import { withoutUnseen } from '../../api/unseen'
import { boundedTo } from '../../extend/packs/sentence'
import { isRaw, texts } from '../../extend/packs/client'
import { cleanText } from '../../model/line'

/**
 * The page's side of the factory folders of a workspace: the folders that a person copied into `open-factory`
 * and that the server lists and draws (server/factoryDoor.ts). Both answers are a stranger's as far as the page
 * knows: each field is read for what it must be, and every word that is shown is cleaned and has an end
 * whatever a server sends (`shown`). The drawing comes as the text of a diagram's file and is handed on as text:
 * its one reader is the reader of a file, and what a drawing holds is counted from what that reader read.
 */

export const FACTORY_FOLDERS_ADDRESS = '/api/open-factory'

/** How long an answer is waited for, in ms: what has not come by then is given up. */
export const FOLDERS_WITHIN = 15_000

/** What the page takes of one answer at the most: rows, letters of a name, sentences and letters of each; and the letters of what is said once a folder is drawn. */
export const FOLDERS_SHOWN = { rows: 40, name: 80, sentences: 48, sentence: 400, path: 4_096, saying: 600 } as const

export interface FactoryFolderRow {
  name: string
  /** The files of it that are read; null where the server did not count them. */
  files: number | null
}

export interface FactoryFoldersListed {
  /** Where the folders lie, as the server says it. */
  path: string
  folders: FactoryFolderRow[]
  /** What the server says of the list, in its own sentences. */
  said: string[]
}

/** What the server answers where it does not do what was asked: why, in its own sentence. */
export interface FactoryFoldersRefused {
  refused: string
}

export interface FactoryFolderDrawn {
  /** The drawing as the text of a diagram's file. */
  file: string
  /** What the server says of the drawing, in its own sentences. */
  said: string[]
}

/**
 * A word of a server as the page shows it: on one line and without controls, as the reader of a file cleans a
 * text (`cleanText`), without the marks that turn a line and the other unseen marks that the app knows
 * (`withoutUnseen`), and within `most` characters.
 */
const shown = (text: string, most: number): string => boundedTo(withoutUnseen(cleanText(text, 'line')), most)

/** The sentences of an answer as they are shown, each once: one that shows nothing is none. */
const sentences = (value: unknown): string[] => [
  ...new Set(
    texts(value)
      .slice(0, FOLDERS_SHOWN.sentences)
      .map((sentence) => shown(sentence, FOLDERS_SHOWN.sentence))
      .filter((sentence) => sentence.trim() !== ''),
  ),
]
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** A row of the list: its name is asked for as it came, so a name that would not be shown as it came is no row, nor is one with a blank at either end. */
function readRow(value: unknown): FactoryFolderRow | null {
  if (!isRaw(value) || typeof value.name !== 'string' || value.name === '' || shown(value.name.trim(), FOLDERS_SHOWN.name) !== value.name) return null
  return { name: value.name, files: isCount(value.files) ? value.files : null }
}

function readListed(answer: unknown): FactoryFoldersListed | null {
  if (!isRaw(answer) || typeof answer.path !== 'string' || !Array.isArray(answer.folders)) return null
  const named = new Set<string>()
  const folders = answer.folders
    .slice(0, FOLDERS_SHOWN.rows)
    .map(readRow)
    .filter((row) => row !== null)
    // One row a name: the first.
    .filter((row) => named.size !== named.add(row.name).size)
  return { path: shown(answer.path, FOLDERS_SHOWN.path), folders, said: sentences(answer.said) }
}

function readDrawn(answer: unknown): FactoryFolderDrawn | null {
  if (!isRaw(answer) || typeof answer.file !== 'string') return null
  return { file: answer.file, said: sentences(answer.said) }
}

/** What the server answers, as it parsed, with whether it took the request; null where no answer came, none in time, or none that parses. */
async function answerAt(address: string, method: 'GET' | 'POST'): Promise<{ ok: boolean; body: unknown } | null> {
  try {
    const response = await fetch(address, { method, cache: 'no-store', signal: AbortSignal.timeout(FOLDERS_WITHIN) })
    return { ok: response.ok, body: await response.json() }
  } catch {
    return null
  }
}

/** Why the server refused, in its own sentence as it is shown; null where it said none. */
function readRefused(body: unknown): FactoryFoldersRefused | null {
  const [refused] = isRaw(body) ? sentences([body.error]) : []
  return refused === undefined ? null : { refused }
}

/** The factory folders of the workspace as they are now; `refused` with the server's sentence where it lists none; null where no list came. */
export async function askFactoryFolders(): Promise<FactoryFoldersListed | FactoryFoldersRefused | null> {
  const answer = await answerAt(FACTORY_FOLDERS_ADDRESS, 'GET')
  if (answer === null) return null
  return answer.ok ? readListed(answer.body) : readRefused(answer.body)
}

/**
 * The drawing of one folder of the list, read anew by the server at every asking; `refused` with the server's
 * sentence where it draws none; null where no answer came, or one of another form.
 */
export async function askFactoryFolderDrawn(name: string): Promise<FactoryFolderDrawn | FactoryFoldersRefused | null> {
  const answer = await answerAt(`${FACTORY_FOLDERS_ADDRESS}/${encodeURIComponent(name)}/open`, 'POST')
  if (answer === null) return null
  return answer.ok ? readDrawn(answer.body) : readRefused(answer.body)
}
