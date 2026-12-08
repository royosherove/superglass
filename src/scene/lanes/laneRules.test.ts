import { describe, expect, it } from 'vitest'
import type { Standing } from '../../lanes'
import { belowTitles, clearOf, lanesToDraw, sheetOfMost, TITLE_FLOOR, titleFloor } from './laneRules'

const SHEET = { minX: -200, maxX: 1800, minZ: -300, maxZ: 1500 }
/** The sheets that are shown, from the lowest up. */
const STACK = ['low', 'mid', 'top']
const lane = (key: string, from: number, to: number, others: Array<{ key: string; shapes: number }> = [], onLayer: Record<string, number> = {}) => ({ key, title: key[0].toUpperCase() + key.slice(1), color: '#2563eb', from, to, others, onLayer })
const nameOf = (key: string) => (key === 'none' ? null : key[0].toUpperCase() + key.slice(1))

describe('the lanes the stage draws', () => {
  it('are none unless the strips are apart', () => {
    const standing: Standing = { apart: false, lanes: [lane('platform', 0, 400), lane('security', 300, 800)] }
    expect(lanesToDraw(standing, SHEET, STACK, nameOf)).toEqual([])
  })

  it('are ONE title a lane at the sheets’ left edge, on the hair line that parts it from the lane before', () => {
    const standing: Standing = { apart: true, lanes: [lane('platform', 0, 400), lane('security', 600, 800), lane('data', 1100, 1300)] }
    const drawn = lanesToDraw(standing, SHEET, STACK, nameOf)
    expect(drawn.map((one) => [one.title, one.at, one.line])).toEqual([
      ['Platform', { x: -200, z: -100 }, null],
      ['Security', { x: -200, z: 500 }, 500],
      ['Data', { x: -200, z: 950 }, 950],
    ])
    expect(drawn.every((one) => one.width === 2000 && one.also === null)).toBe(true)
  })

  it('say in a second line the shapes of other teams in a lane’s zones, and never “no team” as a team', () => {
    const standing: Standing = { apart: true, lanes: [lane('platform', 0, 400, [{ key: 'security', shapes: 2 }, { key: 'none', shapes: 3 }]), lane('security', 600, 800, [{ key: 'none', shapes: 1 }])] }
    expect(lanesToDraw(standing, SHEET, STACK, nameOf).map((one) => one.also)).toEqual(['with 2 shapes of Security in its zones', null])
  })

  it('stand a title on the sheet that holds most of its lane’s shapes, and of two that hold as many on the lower', () => {
    expect(sheetOfMost({ low: 2, mid: 5, top: 1 }, STACK)).toBe('mid')
    expect(sheetOfMost({ top: 2, mid: 2 }, STACK)).toBe('mid')
    expect(sheetOfMost({ top: 3, mid: 1, low: 3 }, STACK)).toBe('low')
    const standing: Standing = { apart: true, lanes: [lane('platform', 0, 400, [], { low: 1, top: 3 }), lane('security', 600, 800, [], { mid: 2, top: 2 })] }
    expect(lanesToDraw(standing, SHEET, STACK, nameOf).map((one) => one.sheet)).toEqual(['top', 'mid'])
  })

  it('keep a title’s first line at 28 px at the least, and larger on a large stage', () => {
    expect(titleFloor(600)).toBe(TITLE_FLOOR)
    expect(titleFloor(1000)).toBe(44)
  })

  it('draw a title to the right of the legend where the legend would cover it, and where it stands otherwise', () => {
    const legend = { x: 12, y: 240, width: 258, height: 320 }
    expect(clearOf(legend, { x: 60, y: 300 }, 28)).toBe(210)
    expect(clearOf(legend, { x: 60, y: 230 }, 28)).toBe(210)
    expect(clearOf(legend, { x: 60, y: 200 }, 28)).toBe(0)
    expect(clearOf(legend, { x: 300, y: 300 }, 28)).toBe(0)
    expect(clearOf(null, { x: 60, y: 300 }, 28)).toBe(0)
  })

  it('draw a title under a title it would lie on, under both where a second lies there, and where it stands otherwise', () => {
    const first = { x: 100, y: 100, width: 200, height: 40 }
    const title = { x: 150, y: 120, width: 180, height: 40 }
    expect(belowTitles(title, [first])).toBe(24)
    expect(belowTitles(title, [first, { x: 120, y: 150, width: 200, height: 40 }])).toBe(74)
    expect(belowTitles({ ...title, y: 150 }, [first])).toBe(0)
    expect(belowTitles({ ...title, x: 320 }, [first])).toBe(0)
    expect(belowTitles(title, [])).toBe(0)
  })
})
