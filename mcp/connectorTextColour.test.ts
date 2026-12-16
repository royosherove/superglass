import { afterAll, describe, expect, it } from 'vitest'
import { byMcpInTurn, closeThreeDoors, freshWorkspace } from './threeDoors'

/**
 * The tool connect_shapes hands the colour of a label and of its plate on as it was sent: the operation reads
 * it, so what is no colour is answered by the sentence of the operation, which says what to send.
 */

const SHAPES = [
  { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' },
  { op: 'addShape', id: 'next', concept: 'agent', label: 'Next desk' },
]

const sentence = (field: string): string => `"${field}" must be a colour written as # and three or six hex digits, like "#3d6dff", or null for the usual colour.`
const connectWith = (style: object) => ({ tool: 'connect_shapes', args: { connections: [{ from: 'desk', to: 'next', style }] } })

afterAll(closeThreeDoors)

describe('the colour of the text of a connector and of the plate under it, at the tool connect_shapes', () => {
  it('a number or a list for either is answered by the one sentence of the operation, and a colour is laid and read back', async () => {
    const colour = String.fromCodePoint(35, 97, 98, 99)
    const asked = (['textColor', 'textBackground'] as const).flatMap((field) => [5, [colour]].map((value) => ({ field, ...connectWith({ [field]: value }) })))
    const answers = await byMcpInTurn(await freshWorkspace(SHAPES), [...asked, connectWith({ textColor: '#AABBCC', textBackground: '#113355' }), { tool: 'get_diagram', args: {} }])
    asked.forEach(({ field }, at) => {
      expect(answers[at].ok, answers[at].text).toBe(false)
      expect(answers[at].text).toContain(sentence(`style.${field}`))
    })
    const [connected, read] = answers.slice(asked.length)
    expect(connected.ok, connected.text).toBe(true)
    expect(read.text).toContain('text colour #aabbcc, text background #113355')
  })
})
