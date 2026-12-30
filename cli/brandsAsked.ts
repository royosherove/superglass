import type { BrandFontSaved, BrandRemoved, BrandSaved, BrandShown, BrandsListed } from '../server/brandDoor'
import { refuseNoId } from '../server/brandDoor'
import { isRecord, showBare } from '../src/api/fields'
import type { FontCutName } from '../src/files/fontCut'
import { NAME } from '../src/name.mjs'
import { AnswerTooLong, ServerError, ServerOlder, ServerUnreachable } from './client'
import type { ArchClient } from './client'
import { CliError, EXIT } from './errors'
import { commandName } from './host/installed'

/**
 * The routes of a server under `/api/brands`, for the command line and for the tools: each answer is held to what
 * its reader says of it, and a refusal is thrown in the words of the server. An id that no brand can have is refused
 * here as the server refuses it, since "." and ".." would name another address.
 */

const ROUTE = '/api/brands'
const LONGEST_ERROR = 2_000
/** How long an answer is waited for, in ms: the pictures of a brand may take seconds to judge, and the diagrams that wear it are looked through. */
export const BRAND_WITHIN = 60_000
/** The most bytes of an answer that are read. The longest honest one is the list of a full workspace, or a brand said twice: as fields and as text. */
export const BRAND_ANSWER_MOST = 4 * 1024 * 1024

const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')

/** What a request does to a brand, for the case that no answer says whether it was done. */
interface Does {
  id: string
  what: 'written' | 'removed'
}

/** Says that an answer did not come whole: in time, or within its bytes. Whatever else went wrong is said as it is. */
function notAnswered(error: unknown, { url }: ArchClient, does: Does | undefined): unknown {
  const late = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
  if (!late && !(error instanceof AnswerTooLong)) return error
  const said = late ? `The server at ${url} did not answer within ${BRAND_WITHIN / 1000} seconds.` : error.message
  const then = does ? ` Not known whether it was ${does.what}. To see what stands there: ${commandName()} brand show ${does.id} --server ${url}` : ''
  return new CliError(`${said}${then}`, late ? EXIT.unavailable : EXIT.failed)
}

/** One request, with JSON or bytes for a body: its answer where it has a text and is what `holds` asks for. `does`: what the request changes, where it changes anything. */
async function asked<T>(client: ArchClient, method: string, address: string, holds: (answer: Record<string, unknown>) => boolean, does?: Does, body?: unknown): Promise<T> {
  const asking = body instanceof Uint8Array ? client.requestBytes(method, address, body, BRAND_WITHIN, BRAND_ANSWER_MOST) : client.request(method, address, body, BRAND_WITHIN, BRAND_ANSWER_MOST)
  const { status, body: answer } = await asking.catch((error: unknown) => {
    throw notAnswered(error, client, does)
  })
  if (status >= 200 && status < 300) {
    if (!isRecord(answer) || typeof answer.text !== 'string' || !holds(answer)) throw new ServerUnreachable(client.url, `what answered there is not ${NAME.withArticle} server`)
    return answer as T
  }
  const said = isRecord(answer) && typeof answer.error === 'string' ? answer.error.slice(0, LONGEST_ERROR) : ''
  // A server that knows no brands says that there is no such address.
  if (status === 404 && !/^There is no (brand|diagram) /.test(said)) throw new ServerOlder(client.url, '"brand"')
  throw new ServerError(status, said || `The server answered with ${status}.`)
}

/** The address of one brand. @throws WorkspaceError for an id that no brand can have */
function at(id: string): string {
  refuseNoId(id)
  return `${ROUTE}/${encodeURIComponent(id)}`
}

export const askBrands = (client: ArchClient): Promise<BrandsListed> => asked(client, 'GET', ROUTE, ({ brands }) => Array.isArray(brands))

export const askBrand = async (client: ArchClient, id: string): Promise<BrandShown> => asked(client, 'GET', at(id), ({ brand }) => isRecord(brand))

export const askToKeep = async (client: ArchClient, id: string, sent: unknown, replace: boolean, force = false): Promise<BrandSaved> =>
  asked(client, 'PUT', `${at(id)}?${new URLSearchParams({ ...(replace && { replace: 'true' }), ...(force && { force: 'true' }) })}`, ({ warnings }) => isTexts(warnings), { id, what: 'written' }, sent)

/** What is said beside a font file: the name that it goes by, whether one that is there gives way, and whether its place is only looked at. */
interface FontAsk {
  name?: string
  replace: boolean
  dryRun: boolean
}

/** Gives a brand the file of one cut of its font. */
export async function askToKeepFont(client: ArchClient, id: string, cut: FontCutName, bytes: Uint8Array, { name, replace, dryRun }: FontAsk): Promise<BrandFontSaved> {
  const query = new URLSearchParams({ cut, ...(name !== undefined && { name }), ...(replace && { replace: 'true' }), ...(dryRun && { dryRun: 'true' }) })
  const saved = await asked<BrandFontSaved>(client, 'PUT', `${at(id)}/font?${query}`, ({ font, file, warnings, wornAsItWas }) => typeof font === 'string' && typeof file === 'string' && isTexts(warnings) && isTexts(wornAsItWas), dryRun ? undefined : { id, what: 'written' }, bytes)
  if (dryRun && saved.dryRun !== true) throw new ServerOlder(client.url, '"dryRun"', `It wrote ${showBare(saved.file)}.`)
  return saved
}

export const askToRemove = async (client: ArchClient, id: string): Promise<BrandRemoved> => asked(client, 'DELETE', at(id), ({ deleted }) => deleted === true, { id, what: 'removed' })
