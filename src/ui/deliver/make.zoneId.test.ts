import { afterEach, describe, expect, it } from 'vitest'
import { zoneDrawing } from '../../export/testing/accountSign'
import type { ArchDocument } from '../../model/types'
import { useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { makeDocument } from './make'

/*
 * The pictures of the design document name a shape as the stage draws it: an account zone with its id on a
 * line of its own under its name, a Diagram shape with what it links to. A drawing with neither is drawn as
 * it was.
 */

const MADE = '2026-12-19T04:00:00.000Z'

/** The lines of text of the pictures of a document, each as it is written. */
const linesOf = (html: string): string[] => [...html.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((line) => line[1])

/** The drawing of one account zone named Payments, with this id. */
function zoneWithId(id: string): ArchDocument {
  const doc = zoneDrawing('aws-account')
  doc.nodes.zone = { ...doc.nodes.zone, accountId: id }
  return doc
}

afterEach(() => useWorkspaceNames.setState({ names: undefined }))

describe('the pictures of the design document of a drawing with an account zone', () => {
  it('draw the id of the account on a line of its own under the name of the zone, and the text says it once', async () => {
    const { html, markdown } = await makeDocument(zoneWithId('acct-prod-0042'), { made: MADE })
    const lines = linesOf(html)
    expect(lines.filter((line) => line === 'acct-prod-0042')).toHaveLength(1)
    expect(lines.indexOf('acct-prod-0042')).toBe(lines.indexOf('Payments') + 1)
    expect(markdown).toContain('On this layer: "Payments" (account id acct-prod-0042).')
    expect(markdown).not.toContain('Payments\nacct-prod-0042')
  })

  it('draw a zone with no id as before: the same bytes as the document of the drawing that never had one', async () => {
    const never = await makeDocument(zoneDrawing('aws-account'), { made: MADE })
    const takenOff = zoneWithId('acct-prod-0042')
    delete takenOff.nodes.zone.accountId
    const again = await makeDocument(takenOff, { made: MADE })
    expect(again.html).toBe(never.html)
    expect(again.markdown).toBe(never.markdown)
    expect(linesOf(never.html)).toContain('Payments')
  })

  it('draw a Diagram shape with the diagram it links to under its name, by the names of the workspace', async () => {
    const doc = zoneDrawing('linked-diagram')
    doc.nodes.zone = { ...doc.nodes.zone, linkedDiagram: 'billing.superglass.json' }
    useWorkspaceNames.setState({ names: new Map([['billing', 'Billing flows']]) })
    const lines = linesOf((await makeDocument(doc, { made: MADE })).html)
    expect(lines.indexOf('Billing flows')).toBe(lines.indexOf('Payments') + 1)
  })
})
