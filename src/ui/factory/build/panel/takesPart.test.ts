import { describe, expect, it } from 'vitest'
import { applyOps } from '../../../../api/ops'
import type { Op } from '../../../../api/ops'
import { readFactory } from '../../../../factory/engine/graph'
import { createDocument } from '../../../../model/defaults'
import { takesPartWords } from './factoryRows'

describe('the line about what takes part, over a blueprint of the pack Open Factory Spec', () => {
  // An automation feeds Start; three stages run to End, the second asks a human gate; the foreman and two workers do the stages on a runner.
  const shapes: ReadonlyArray<[id: string, part: string]> = [
    ['automation', 'automation'],
    ['start', 'start'],
    ['spec', 'stage'],
    ['build', 'stage'],
    ['review', 'stage'],
    ['end', 'end'],
    ['gate', 'gate'],
    ['foreman', 'foreman'],
    ['coder', 'worker'],
    ['reviewer', 'worker'],
    ['runner', 'runner'],
  ]
  const steps: ReadonlyArray<[from: string, to: string]> = [['automation', 'start'], ['start', 'spec'], ['spec', 'build'], ['build', 'review'], ['review', 'end'], ['build', 'gate']]
  const doers: ReadonlyArray<[from: string, to: string]> = [['spec', 'foreman'], ['build', 'coder'], ['review', 'reviewer'], ['coder', 'runner'], ['reviewer', 'runner']]
  const drawn = (lines: ReadonlyArray<[from: string, to: string]>) =>
    readFactory(applyOps(createDocument('A blueprint'), [...shapes.map(([id, part]): Op => ({ op: 'addShape', id, concept: `open-factory-${part}` })), ...lines.map(([from, to]): Op => ({ op: 'connect', from, to }))]).doc)

  it('counts every shape that takes part: three stages are three steps by agents, and the three workers that do them stand last', () => {
    expect(takesPartWords(drawn([...steps, ...doers]), '')).toBe('11 shapes take part: 3 by agents, 2 by code, 1 by a person, 2 systems, 3 workers that do a stage.')
  })

  it('says one worker that does a stage in the singular', () => {
    expect(takesPartWords(drawn([...steps, ['build', 'coder']]), '')).toBe('11 shapes take part: 5 by agents, 2 by code, 1 by a person, 2 systems, 1 worker that does a stage.')
  })

  it('counts a worker that no stage holds as the step it is', () => {
    expect(takesPartWords(drawn(steps), '')).toBe('11 shapes take part: 6 by agents, 2 by code, 1 by a person, 2 systems.')
  })
})
