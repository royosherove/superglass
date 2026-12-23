import { describe, expect, it } from 'vitest'
import { INCIDENT, STRIDE, kindsSaid } from '../../threats/stride'
import { SAMPLES, loadSample } from '../index'

/** The examples that follow an incident response playbook, each with the letters of the kinds of threat it is a case of, in the order of the word STRIDE. */
const PLAYBOOKS: ReadonlyArray<readonly [id: string, letters: string]> = [
  ['stolen-access-key', 'S E'],
  ['ransomware-in-a-cloud-account', 'T D'],
  ['data-leaves-through-a-staff-account', 'R I'],
]

/** The letters of the kinds that the reader of a threat model finds on an example: at a shape with a response, and anywhere else. */
function saidOn(id: string): { atTheIncident: string[]; elsewhere: string[] } {
  const drawing = loadSample(id)
  if (!drawing) return { atTheIncident: [], elsewhere: [] }
  const said = kindsSaid(drawing)
  const letters = (ones: typeof said): string[] => ones.flatMap((one) => one.kinds.map((kind) => kind.letter))
  const atAnIncident = (shape: string): boolean => drawing.nodes[shape]?.concept === INCIDENT
  return { atTheIncident: letters(said.filter((one) => atAnIncident(one.shape))), elsewhere: letters(said.filter((one) => !atAnIncident(one.shape))) }
}

describe('the incident response examples and the six kinds of threat', () => {
  it.each(PLAYBOOKS)('%s says its two kinds at its Incident and nowhere else, and names them on its card', (id, letters) => {
    expect(saidOn(id)).toEqual({ atTheIncident: letters.split(' '), elsewhere: [] })
    const card = SAMPLES.find((sample) => sample.id === id)
    for (const kind of STRIDE.filter((one) => letters.includes(one.letter))) expect(card?.description, kind.name).toContain(kind.name.toLowerCase())
  })

  it('together they say all six kinds, each kind once', () => {
    const all = PLAYBOOKS.flatMap(([id]) => saidOn(id).atTheIncident)
    expect([...all].sort()).toEqual(STRIDE.map((kind) => kind.letter).sort())
    expect(new Set(all).size).toBe(6)
  })
})
