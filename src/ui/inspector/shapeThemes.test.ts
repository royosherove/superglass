import { describe, expect, it } from 'vitest'
import { registerShapeTheme } from '../../art'
import { createNode } from '../../model/defaults'
import { artworkSource, SAMPLE_CONCEPTS, themeSamples } from './shapeThemes'

const picture = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="8" y="8" width="80" height="80" fill="${fill}" data-role="body"/></svg>`

// A theme that draws every well-known concept, one that draws some of them, and one that draws none of them.
registerShapeTheme(
  { id: 'samples-full', name: 'Full', description: '' },
  Object.fromEntries([...SAMPLE_CONCEPTS, 'unit-tests'].map((id) => [id, picture('#2fc55e')])),
)
registerShapeTheme({ id: 'samples-some', name: 'Some', description: '' }, { slack: picture('#4a154b'), 'unit-tests': picture('#b9f0c9'), evals: picture('#d9c7ff') })
registerShapeTheme({ id: 'samples-other', name: 'Other', description: '' }, { evals: picture('#d9c7ff') })

const drawn = (themeId: string) => themeSamples(themeId).map((node) => `${node.concept}:${node.kind}`)

describe('the samples of a shape theme', () => {
  it('shows the well-known concepts as the theme draws them', () => {
    expect(drawn('samples-full')).toEqual(SAMPLE_CONCEPTS.map((id) => `${id}:art`))
    expect(themeSamples('samples-full')[0].art).toBe('samples-full/always-on-agent')
  })

  it('leaves out what a theme has no picture for and shows others of its pictures instead', () => {
    // Slack is one of the well-known ones; the other two are not, and come after it in the order of the library.
    expect(drawn('samples-some')).toEqual(['slack:art', 'unit-tests:art', 'evals:art'])
    expect(drawn('samples-other')).toEqual(['evals:art'])
  })

  it('shows the basic shapes of the same concepts for the theme without pictures', () => {
    expect(drawn('classic')).toEqual([
      'always-on-agent:cloud',
      'llm-inference:roundedBox',
      'slack:roundedBox',
      'pull-request:roundedBox',
      'production:box',
    ])
    expect(themeSamples('classic')[2].style.fill).toBe('#4a154b')
  })

  it('gives every sample an id of its own', () => {
    const ids = themeSamples('samples-full').map((node) => node.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('where artwork comes from', () => {
  it('names the theme of a built-in picture and tells a picture of the shape\'s own apart', () => {
    expect(artworkSource(createNode({ layerId: 'l', concept: 'slack', theme: 'samples-some' }))).toBe('From the Some theme')
    expect(artworkSource({ artSvg: picture('#ffffff') })).toBe('Its own picture')
    // Its own picture wins over a built-in one, as it does on the stage.
    expect(artworkSource({ art: 'samples-some/slack', artSvg: picture('#ffffff') })).toBe('Its own picture')
    expect(artworkSource({ art: 'gone/slack' })).toBe('A built-in picture')
  })
})
