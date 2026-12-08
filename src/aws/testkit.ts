import type { ArchDocument, ID } from '../model/types'
import { startDiagram } from '../samples/builder'
import { layerTint } from '../samples/palette'
import { STANDS_FOR_FACT } from './binding'
import { ATTRIBUTES } from './fields'
import type { AttributeKey, SpanRecord } from './fields'

/** For this folder's tests: small drawings with bindings, and spans as records. */

/** What a shape of a test drawing stands for (null: nothing), with its concept and its text where they matter. */
type Drawn = string | null | { stands?: string; concept?: string; label?: string }

/** A drawing of shapes on one layer, by key, each with what it stands for, and connectors from key to key. */
export function drawing(shapes: Readonly<Record<string, Drawn>>, links: ReadonlyArray<readonly [string, string]> = []): ArchDocument {
  const d = startDiagram('A test drawing')
  d.layer('ground', { name: 'Ground', color: layerTint('green'), ground: true })
  Object.entries(shapes).forEach(([key, drawn], index) => {
    const { stands, concept = 'service', label = key } = typeof drawn === 'object' && drawn !== null ? drawn : { stands: drawn ?? undefined }
    d.shape('ground', key, { concept, label, at: [index * 240, 0], ...(stands === undefined ? {} : { factory: { facts: { [STANDS_FOR_FACT]: stands } } }) })
  })
  for (const [from, to] of links) d.link(from, to)
  return d.build()
}

/** The id the builder gives the shape of a key. */
export const id = (key: string): ID => `n_${key}`

/** A span as a record: what is said of it, and its attributes by this folder's own keys. */
export function record(said: Partial<Omit<SpanRecord, 'attributes'>> = {}, attributes: Partial<Record<AttributeKey, string>> = {}): SpanRecord {
  const all = {} as Record<AttributeKey, string>
  for (const key of Object.keys(ATTRIBUTES) as AttributeKey[]) all[key] = attributes[key] ?? ''
  return { trace: 't1', span: 's1', parent: 'p1', name: 'a span', kind: '2', start: '1795716000000000000', end: '1795716000400000000', status: '', message: '', ...said, attributes: all }
}

export const RUNTIME_ARN = 'arn:aws:bedrock-agentcore:eu-west-1:111122223333:runtime/support_agent-AbC123'
export const GATEWAY_ARN = 'arn:aws:bedrock-agentcore:eu-west-1:111122223333:gateway/tools-gw-x1'
