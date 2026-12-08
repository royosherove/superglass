// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readExplanation } from '../../model/explanationRead'
import { CardWords } from './CardWords'

/**
 * The card that says what a shape is and the look beside the field of "Add an explanation…" draw a person's
 * words through this ONE element, with nothing of their own to say about links: so the look shows what the
 * card will show, broken and cut at the same words. It takes no word from its caller
 * about links (the type has none), so the two faces cannot part.
 */
describe('the words of a card, for the card and for the look alike', () => {
  const blocks = readExplanation([{ block: 'text', runs: [{ text: 'Read ' }, { text: 'the runbook', link: 'https://wiki.example.com/runbook' }, { text: ' first.' }] }]).blocks
  const drawn = (): HTMLElement => {
    const html = renderToStaticMarkup(<CardWords blocks={blocks} box={() => {}} cut={false} />)
    return new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html').body
  }

  it('draws a link as a link: it opens a new tab and says where it goes, beside its words', () => {
    const body = drawn()
    const link = body.querySelector('a')
    expect([link?.getAttribute('href'), link?.getAttribute('target'), link?.getAttribute('rel')]).toEqual(['https://wiki.example.com/runbook', '_blank', 'noopener noreferrer'])
    expect(link?.textContent).toBe('the runbook')
    expect(body.textContent).toBe('Read the runbook (wiki.example.com) first.')
  })
})
