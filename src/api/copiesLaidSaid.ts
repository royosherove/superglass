import { someFoundRoom } from '../model/copy'
import type { CopiesLaid } from '../model/copy'
import { homeLoopsNotCopiedSentence } from '../model/homeLoopTravel'
import { picturesLeftOutOfCopies } from '../model/noteDocPictures'
import { SANKEY_LIMITS } from '../model/sankey'
import { count as counted, LIMITS } from '../model/validate'
import { homeLoopsCopiedSaid } from './homeLoopSaid'

/**
 * What the answer of copyShapes says of the laying of the copies itself (`made`, as `layCopies` gave it), a
 * sentence for each thing and in this order: the Sankeys made for the copied bands, what holds as many Sankeys
 * as it keeps, the pictures of copied notes that found no room, the loops that came with the copies and the
 * loops that found no room. `where` names the diagram that the copies were laid in. `said` is the new ids of
 * the Sankeys and of the loops, each list as the operation lists ids.
 */
export function copiesLaidSaid(made: CopiesLaid, where: string, said: { sankeyIds: string; homeLoopIds: string }): string[] {
  const lines: string[] = []
  // Copied bars with the bands between them are a Sankey of their own, never bands of the Sankey of their originals.
  if (made.sankeyIds.length > 0) lines.push(`The copied bands are ${made.sankeyIds.length === 1 ? 'a Sankey' : 'Sankeys'} of their own, ${said.sankeyIds}.`)
  if (made.full) {
    const found = made.sankeyIds.length > 0 ? someFoundRoom(made.sankeyIds.length, made.sankeysLeft ?? 0) : 'the copied bands are plain connectors'
    lines.push(`${made.full === 'diagram' ? `${where[0].toUpperCase()}${where.slice(1)}` : 'The document'} holds ${counted(made.full === 'diagram' ? SANKEY_LIMITS.sankeys : SANKEY_LIMITS.sankeysOfDocument)} Sankeys, which is the most: ${found}.`)
  }
  if (made.picturesPast) lines.push(`${picturesLeftOutOfCopies(made.picturesPast, LIMITS.explanationPictures)} Each is a picture that is gone in its copy.`)
  if (made.homeLoopIds) lines.push(homeLoopsCopiedSaid(made.homeLoopIds.length, said.homeLoopIds))
  if (made.homeLoopsPast) lines.push(homeLoopsNotCopiedSentence(made.homeLoopsPast))
  return lines
}
