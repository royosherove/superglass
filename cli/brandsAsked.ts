import type { BrandFontSaved, BrandRemoved, BrandSaved, BrandShown, BrandsListed } from '../server/brandDoor'
import { refuseNoId } from '../server/brandDoor'
import { isRecord } from '../src/api/fields'
import { NAME } from '../src/name.mjs'
import { ServerError, ServerOlder, ServerUnreachable } from './client'
import type { ArchClient } from './client'

/**
 * The routes of a server under `/api/brands`, for the command line and for the tools: each answer is held to what
 * its reader says of it, and a refusal is thrown in the words of the server. An id that no brand can have is refused
 * here as the server refuses it, since "." and ".." would name another address.
 */

const ROUTE = '/api/brands'
const LONGEST_ERROR = 2_000

const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')

/** One request, with JSON or bytes for a body: its answer where it has a text and is what `holds` asks for. */
async function asked<T>(client: ArchClient, method: string, address: string, holds: (answer: Record<string, unknown>) => boolean, body?: unknown): Promise<T> {
  const { status, body: answer } = body instanceof Uint8Array ? await client.requestBytes(method, address, body) : await client.request(method, address, body)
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

export const askToKeep = async (client: ArchClient, id: string, sent: unknown, replace: boolean): Promise<BrandSaved> =>
  asked(client, 'PUT', `${at(id)}${replace ? '?replace=true' : ''}`, ({ warnings }) => isTexts(warnings), sent)

/** Gives a brand the file of one cut of its font. `query`: the cut, the name and whether one that is there gives way. */
export const askToKeepFont = async (client: ArchClient, id: string, query: URLSearchParams, bytes: Uint8Array): Promise<BrandFontSaved> =>
  asked(client, 'PUT', `${at(id)}/font?${query}`, ({ font, file, warnings, wornAsItWas }) => typeof font === 'string' && typeof file === 'string' && isTexts(warnings) && isTexts(wornAsItWas), bytes)

export const askToRemove = async (client: ArchClient, id: string): Promise<BrandRemoved> => asked(client, 'DELETE', at(id), ({ deleted }) => deleted === true)
