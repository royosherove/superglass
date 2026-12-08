// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { doors } from '../../doors'
import type { Tutorial } from '../../types'
import { sentencesOf } from './tableTesting'

/*
 * The one word of the product's that ../../doors.test.ts does not hold for every lesson: a connector is never
 * a "link", and neither is a line of waiting work. Held here once, for every lesson of the table.
 */

const lessons: Tutorial[] = []

beforeAll(async () => {
  for (const door of doors()) if (door.load) lessons.push(await door.load())
})

describe('the sentences of every lesson', () => {
  it('never say “link”: the product’s word is “connector”', () => {
    expect(lessons.length).toBe(doors().length)
    for (const lesson of lessons) {
      for (const { where, text } of sentencesOf(lesson)) expect(text.toLowerCase(), `${lesson.id}.${where}`).not.toMatch(/\blink\b/)
    }
  })
})
