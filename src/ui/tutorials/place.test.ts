import { describe, expect, it } from 'vitest'
import { placeWelcome } from '../factory/welcomeOnce'
import type { Box } from '../factory/welcomeOnce'
import { placeCard } from './place'

/*
 * Where the tutorial's card stands, on the stages that were measured in the app: at the top wherever a place
 * beside the open view's card is free, narrower; never over a card, a bar or the view cube's corner.
 */

/** As the card measures: 120 tall at its full width, taller when it is narrower (its sentence wraps). */
const heightAt = (width: number): number => (width >= 440 ? 120 : width >= 280 ? 138 : 174)
const hits = (place: { left: number; top: number; width: number }, box: Box): boolean =>
  place.left < box.right && box.left < place.left + place.width && place.top < box.bottom && box.top < place.top + heightAt(place.width)

const WIDE = { width: 932, height: 614 }
const LOW = { width: 676, height: 534 }
/** The open view's card at the top left, and the bars along the bottom. */
const viewCard = (height: number): Box => ({ left: 12, top: 12, right: 352, bottom: 12 + height })
const bars = (stage: { width: number; height: number }): Box => ({ left: 12, top: stage.height - 50, right: stage.width - 12, bottom: stage.height - 12 })
const cube = (stage: { width: number }): Box => ({ left: stage.width - 120, top: 0, right: stage.width, bottom: 120 })

describe('placeCard', () => {
  it('stands where the welcome card would wherever that is at the top', () => {
    for (const others of [[bars(WIDE)], [viewCard(398), bars(WIDE)], [viewCard(398), bars(WIDE), cube(WIDE)]]) {
      const place = placeCard(WIDE, others, heightAt, others.length === 3)
      expect(place).toEqual(placeWelcome(WIDE, others, heightAt))
      expect(place.top).toBe(12)
    }
    expect(placeCard(WIDE, [bars(WIDE)], heightAt, false)).toEqual({ left: 206, top: 12, width: 520 })
  })

  it('stands beside a short view card at the top, narrower, where the welcome card would go under it into the middle of the stage', () => {
    const others = [viewCard(236), bars(LOW)]
    // The welcome card's own answer: its full width, under the view's card.
    expect(placeWelcome(LOW, others, heightAt)).toEqual({ left: 78, top: 260, width: 520 })
    const place = placeCard(LOW, others, heightAt, false)
    expect(place.top).toBe(12)
    expect(place.left).toBeGreaterThanOrEqual(352 + 12)
    expect(place.width).toBeGreaterThanOrEqual(240)
    expect(place.left + place.width).toBeLessThanOrEqual(LOW.width - 12)
    for (const box of others) expect(hits(place, box)).toBe(false)
  })

  it('stands just under the view cube\'s corner in 3D where the top has no place beside', () => {
    const others = [viewCard(236), bars(LOW), cube(LOW)]
    const place = placeCard(LOW, others, heightAt, true)
    expect(place.top).toBe(132)
    expect(place.left).toBeGreaterThanOrEqual(364)
    expect(place.width).toBeGreaterThanOrEqual(240)
    for (const box of others) expect(hits(place, box)).toBe(false)
    expect(place.top).toBeLessThan(placeWelcome(LOW, others, heightAt).top)
  })

  it('goes under, as the welcome card does, where no place beside is free', () => {
    // A view card so wide that less than the card's least width is left beside it.
    const wide: Box = { left: 12, top: 12, right: 500, bottom: 200 }
    const others = [wide, bars(LOW)]
    const place = placeCard(LOW, others, heightAt, false)
    expect(place).toEqual(placeWelcome(LOW, others, heightAt))
    for (const box of others) expect(hits(place, box)).toBe(false)
  })

  it('is never over anything that floats on the stage, and never off it, on the stages that were measured', () => {
    for (const stage of [WIDE, LOW]) {
      for (const tall of [236, 292, 357, 398, 420]) {
        for (const spatial of [false, true]) {
          const others = [viewCard(tall), bars(stage), ...(spatial ? [cube(stage)] : [])]
          const place = placeCard(stage, others, heightAt, spatial)
          const name = `${stage.width} x ${stage.height}, a view card ${tall} tall, ${spatial ? '3D' : 'flat'}`
          for (const box of others) expect(hits(place, box), name).toBe(false)
          expect(place.left, name).toBeGreaterThanOrEqual(12)
          expect(place.left + place.width, name).toBeLessThanOrEqual(stage.width - 12)
          expect(place.top + heightAt(place.width), name).toBeLessThanOrEqual(stage.height - 12)
          expect(place.width, name).toBeGreaterThanOrEqual(240)
        }
      }
    }
  })
})
