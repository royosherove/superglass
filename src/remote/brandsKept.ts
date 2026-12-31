import { create } from 'zustand'
import type { Brand } from '../look/brand'
import { brandCalled } from '../look/brandCalled'
import { useRemote } from './status'

/**
 * The page's side of the brands of its workspace (server/brandDoor.ts): which there are, what one says, and how one
 * is kept. A page that no server answers asks nothing and has none.
 *
 * What comes is a file that anybody may have written. The list is read for its words and no more; a brand is read
 * by the reader of brands (../look/brandRead.ts), its pictures by the judge of every picture that is sent.
 */

const ADDRESS = '/api/brands'
/** How long an answer is waited for, in ms. */
const WITHIN = 10_000
/** The most brands that the page lists, and the most letters of a name: as many as a workspace keeps and a brand has. */
const MOST = { brands: 200, name: 80, sentence: 600 }

/** A brand as the page lists it. */
export interface BrandHere {
  id: string
  /** As the page says it (`brandCalled`). */
  name: string
  /** It has a picture "logo". */
  logo: boolean
}

interface BrandsHere {
  brands: readonly BrandHere[]
  /** The ids of the files that are there and cannot be read as a brand. */
  unreadable: readonly string[]
  /** The workspace has said which there are since the page came to it, or to another diagram of it. */
  known: boolean
}

/** What the page has where no workspace has said anything. */
export const NO_BRANDS_KNOWN: BrandsHere = { brands: [], unreadable: [], known: false }

export const useBrands = create<BrandsHere>()(() => NO_BRANDS_KNOWN)

const isRaw = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The brands of an answer, those that can be read, by their names, and the ids of the rest. */
function readList(answer: unknown): { brands: BrandHere[]; unreadable: string[] } {
  const listed = isRaw(answer) && Array.isArray(answer.brands) ? answer.brands.slice(0, MOST.brands) : []
  const brands = listed
    .flatMap((one): BrandHere[] => (isRaw(one) && typeof one.id === 'string' && typeof one.name === 'string' && one.error === undefined ? [{ id: one.id, name: brandCalled(one.name.slice(0, MOST.name), one.id), logo: one.logo === true }] : []))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  return { brands, unreadable: listed.flatMap((one): string[] => (isRaw(one) && typeof one.id === 'string' && one.error !== undefined ? [one.id] : [])) }
}

interface Answer {
  status: number
  body: unknown
}

/** What the server answers; null where none comes. */
async function asked(address: string, init?: RequestInit): Promise<Answer | null> {
  try {
    const response = await fetch(address, { cache: 'no-store', signal: AbortSignal.timeout(WITHIN), ...init })
    return { status: response.status, body: await response.json().catch(() => null) }
  } catch {
    return null
  }
}

const isOk = (answer: Answer | null): answer is Answer => answer !== null && answer.status >= 200 && answer.status < 300

let underWay: Promise<void> | null = null

/** Asks which brands there are. An answer that does not come leaves the list as it was; a page with no server has none. */
export function askBrands(): Promise<void> {
  if (!useRemote.getState().connected) {
    const { brands, unreadable, known } = useBrands.getState()
    if (known || brands.length + unreadable.length > 0) useBrands.setState(NO_BRANDS_KNOWN)
    return Promise.resolve()
  }
  underWay ??= asked(ADDRESS).then((answer) => {
    underWay = null
    if (!isOk(answer) || !useRemote.getState().connected) return
    const read = { ...readList(answer.body), known: true }
    const { brands, unreadable, known } = useBrands.getState()
    if (JSON.stringify(read) !== JSON.stringify({ brands, unreadable, known })) useBrands.setState(read)
  })
  return underWay
}

/** Asks which brands there are where the page does not know yet: one ask, however many need the answer. */
export const askBrandsOnce = (): Promise<void> => (useBrands.getState().known ? Promise.resolve() : askBrands())

/** The page goes to another diagram of its workspace: the brands it has stay, and are asked for once more. */
export function brandsToAskAgain(): void {
  if (useBrands.getState().known) useBrands.setState({ known: false })
}

/** Why a brand did not come, or was not kept: the workspace's own sentence, or null where no answer came. */
export type NotDone = { refused: string | null; status?: number }

const refusal = (answer: Answer | null): NotDone => ({ refused: answer && isRaw(answer.body) && typeof answer.body.error === 'string' ? answer.body.error.slice(0, MOST.sentence) : null, ...(answer && { status: answer.status }) })

/** The brand of an id, as its file says it now. `pictures`: its pictures come with it, judged; whoever lays the brand needs none. `picturesLeft`: the names of those that are too much work together, and do not come. */
export async function brandById(id: string, pictures: 'with pictures' | 'no pictures'): Promise<{ brand: Brand; picturesLeft?: string[] } | NotDone> {
  const answer = await asked(`${ADDRESS}/${encodeURIComponent(id)}`)
  if (!isOk(answer) || !isRaw(answer.body)) return refusal(answer)
  const [{ readBrand }, { judgeSentArtwork }] = await Promise.all([import('../look/brandRead'), import('../api/sentArtwork')])
  const sent = answer.body.brand
  const { brand, faults, picturesLeft } = readBrand(pictures === 'no pictures' && isRaw(sent) ? { ...sent, pictures: undefined } : sent, judgeSentArtwork, true)
  return brand && faults.length === 0 ? { brand, ...(picturesLeft && { picturesLeft }) } : { refused: faults.join(' ') || null }
}

/** Keeps a brand under an id. One that stands there gives way only where `replace` says so; without it the answer has the status 409. */
export async function keepBrand(id: string, file: Record<string, unknown>, replace: boolean): Promise<{ kept: true } | NotDone> {
  const answer = await asked(`${ADDRESS}/${encodeURIComponent(id)}${replace ? '?replace=true' : ''}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(file) })
  if (!isOk(answer)) return refusal(answer)
  await askBrands()
  return { kept: true }
}
