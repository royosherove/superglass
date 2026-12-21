import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AS_NOTE, EXPLAIN_LIMITS } from '../../model/explanationRead'
import { largestPng } from '../../model/testing/lettersLookedAt'
import type { ExplanationBlock } from '../../model/types'
import { isEmbeddedImage } from '../../model/validate'
import { Explanation } from './Explanation'

/*
 * What drawing costs where the pictures are large: the blocks that the one renderer is handed were read where
 * they came in, and the rule that reads every letter of a picture is not asked again as they are drawn.
 */

vi.mock('../../model/validate', async (original) => {
  const real = await original<typeof import('../../model/validate')>()
  return { ...real, isEmbeddedImage: vi.fn(real.isEmbeddedImage) }
})

describe('four pictures of the largest size', () => {
  it('are drawn without a reading of every letter of them', () => {
    const blocks: ExplanationBlock[] = ['A', 'B', 'C', 'D'].map((letter) => ({ block: 'picture', src: largestPng(EXPLAIN_LIMITS.picture, letter), alt: '' }))
    const drawn = renderToStaticMarkup(<Explanation blocks={blocks} live={false} as={AS_NOTE} />)
    expect(drawn.split('<img ')).toHaveLength(blocks.length + 1)
    expect(vi.mocked(isEmbeddedImage)).not.toHaveBeenCalled()
  })
})
