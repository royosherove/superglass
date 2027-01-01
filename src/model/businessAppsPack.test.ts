import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import { fallbackTile } from '../art/tile'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { cloudMakers } from './cloudMakers'
import { contrast } from './colors'
import { conceptById, conceptLook, CONCEPTS, createDocument, SHIPPED_PACKS } from './defaults'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Business apps" (builtin/business-apps): the apps where a company keeps its data, a general shape for each kind and the
 * products by name. Each is a tile with a white mark of our own; the mark of a product whose maker forbids look-alikes, or whose rules we have not read, recalls no logo.
 */
const PACK = 'business-apps'
const CRMS: readonly (readonly [id: string, name: string, fill: string])[] = [
  ['business-apps-crm', 'CRM', '#4b6584'],
  ['business-apps-salesforce', 'Salesforce', '#0b6fb8'],
  ['business-apps-hubspot', 'HubSpot', '#c2410c'],
  ['business-apps-dynamics-365', 'Dynamics 365', '#1f4fbf'],
  ['business-apps-zoho-crm', 'Zoho CRM', '#b71c1c'],
  ['business-apps-pipedrive', 'Pipedrive', '#017737'],
]
/** The general shapes of the pack besides the CRM: they stand after it and before the products by name. */
const GENERAL: typeof CRMS = [
  ['business-apps-erp', 'ERP system', '#5a5f9e'],
  ['business-apps-help-desk', 'Help desk', '#2f6f73'],
  ['business-apps-accounting-app', 'Accounting system', '#4f6d3a'],
  ['business-apps-hr-system', 'HR system', '#8a3f5c'],
  ['business-apps-marketing-app', 'Marketing app', '#a34a28'],
  ['business-apps-web-shop', 'Online shop', '#6b4e9b'],
  ['business-apps-web-analytics', 'Web analytics', '#7a5230'],
  ['business-apps-spreadsheet', 'Spreadsheet', '#1f6e5a'],
  ['business-apps-data-connector', 'Data connector', '#5c5f66'],
  ['business-apps-ads-account', 'Ads account', '#9c3d2e'],
]
/** The other products by name: they stand after the CRMs by name. */
const NAMED: typeof CRMS = [
  ['business-apps-zendesk', 'Zendesk', '#17494d'],
  ['business-apps-servicenow', 'ServiceNow', '#1f6b43'],
  ['business-apps-sap', 'SAP', '#0a6ed1'],
  ['business-apps-stripe', 'Stripe', '#5b52f0'],
  ['business-apps-shopify', 'Shopify', '#4a7a2c'],
  ['business-apps-intercom', 'Intercom', '#1b62c4'],
  ['business-apps-netsuite', 'NetSuite', '#36677d'],
  ['business-apps-workday', 'Workday', '#005cb9'],
  ['business-apps-quickbooks', 'QuickBooks', '#3b5b75'],
  ['business-apps-google-analytics', 'Google Analytics', '#b45309'],
  ['business-apps-marketo', 'Marketo', '#5c4c9f'],
  ['business-apps-google-sheets', 'Google Sheets', '#0b7a43'],
  ['business-apps-airtable', 'Airtable', '#1d66d2'],
  ['business-apps-google-ads', 'Google Ads', '#2b5fb0'],
]
const SHAPES = [...CRMS.slice(0, 1), ...GENERAL, ...CRMS.slice(1), ...NAMED]
const IDS = SHAPES.map(([id]) => id)
/** Words that names, hints and search words of the pack share with older shapes, each with what leads for it in the Library and in the search of the catalogue. */
const STILL_LEAD: readonly (readonly [typed: string, inTheLibrary: string, inTheCatalogue: string])[] = [
  ['google', 'gemini-cli', 'gcp-cloud-run'],
  ['analytics', 'azure-log-analytics', 'abstract-product-analytics'],
  ['connect', 'cloud-security-group', 'aws-connect'],
  ['account', 'cloud-account', 'cloud-account'],
  ['data', 'database', 'database'],
  ['sheet', 'everyday-letter', 'everyday-letter'],
  ['payments', 'abstract-payments-billing', 'abstract-payments-billing'],
  ['requests', 'strands-factory', 'strands-factory'],
  ['tickets', 'work-queue', 'work-queue'],
  ['company', 'abstract-company-knowledge', 'external'],
  ['customers', 'abstract-intake-customer-voice', 'aws-connect'],
  ['cost', 'budget', 'wait'],
]
/** What a person says for a kind of app, and what it brings: the general shape first, then products by name. */
const BY_OTHER_WORDS: readonly (readonly [typed: string, brings: readonly string[]])[] = [
  ['email marketing', ['marketing-app', 'hubspot', 'marketo']],
  ['web traffic', ['web-analytics', 'google-analytics']],
  ['website visitors', ['web-analytics', 'google-analytics']],
  ['support tickets', ['help-desk', 'zendesk']],
  ['helpdesk', ['help-desk', 'zendesk', 'intercom']],
  ['ticketing', ['help-desk', 'zendesk']],
  ['service desk', ['help-desk', 'servicenow']],
  ['customer database', ['crm']],
  ['sales pipeline', ['crm']],
  ['webstore', ['web-shop']],
  ['purchase orders', ['erp']],
  ['procurement', ['erp']],
  ['invoicing', ['accounting-app']],
  ['expenses', ['accounting-app']],
  ['recruiting', ['hr-system']],
  ['human resources', ['hr-system']],
  ['payment provider', ['stripe']],
  ['social media ads', ['ads-account']],
]
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === PACK)

describe('the pack "Business apps"', () => {
  it('holds its shapes in this order, each under its name in its colour, as a rounded box of the family Architecture', () => {
    expect(pack()?.shapes.map((shape) => shape.id)).toEqual(IDS)
    for (const [id, name, fill] of SHAPES) expect(conceptById(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind: 'roundedBox', style: { fill } })
  })

  it('stays off the left bar and is no pack of a cloud maker', () => {
    expect(pack()?.bar).toBe(false)
    expect(cloudMakers().map((maker) => maker.id)).not.toContain(PACK)
  })

  it('leads to each shape for its whole name, in the Library and in the search of the catalogue', () => {
    const entries = libraryEntries()
    for (const [id, name] of SHAPES) {
      const found = searchLibrary(entries, name)
      expect([found.entries[found.best]?.id, findConcepts(name)[0]?.id], name).toEqual([id, id])
    }
  })

  it.each(STILL_LEAD)('leaves “%s” with the older shape that leads for it: %s in the Library, %s in the search of the catalogue', (typed, inTheLibrary, inTheCatalogue) => {
    const found = searchLibrary(libraryEntries(), typed)
    expect([found.entries[found.best]?.id, findConcepts(typed)[0]?.id]).toEqual([inTheLibrary, inTheCatalogue])
  })

  it.each(BY_OTHER_WORDS)('is found by “%s”: %s, in the Library and in the search of the catalogue', (typed, brings) => {
    const shapes = brings.map((name) => `${PACK}-${name}`)
    const ofThePack = (ids: readonly string[]) => ids.filter((id) => id.startsWith(PACK))
    const inTheLibrary = ofThePack(searchLibrary(libraryEntries(), typed).entries.map((entry) => entry.id))
    expect(inTheLibrary[0]).toBe(shapes[0])
    expect(inTheLibrary).toEqual(expect.arrayContaining(shapes))
    expect(findConcepts(typed).map((concept) => concept.id)).toEqual(expect.arrayContaining(shapes))
  })

  it('finds the six CRMs for “crm”, the general one first', () => {
    const crms = CRMS.map(([id]) => id)
    const inLibrary = searchLibrary(libraryEntries(), 'crm')
    expect(inLibrary.entries[inLibrary.best]?.id).toBe(crms[0])
    expect(inLibrary.entries.map((entry) => entry.id)).toEqual(expect.arrayContaining(crms))
    const byAnAgent = findConcepts('crm').map((concept) => concept.id)
    expect(byAnAgent[0]).toBe(crms[0])
    expect(byAnAgent).toEqual(expect.arrayContaining(crms))
  })

  it('is drawn by the names of its shapes, and the drawing is saved and opened again with nothing mended', () => {
    const laid = applyOps(createDocument('Where the data comes from'), SHAPES.map(([, name]) => ({ op: 'addShape', concept: name })))
    const opened = parseDocument(JSON.parse(serializeDocument(laid.doc)))
    expect(opened.repairs).toBe(0)
    expect(Object.values(opened.doc.nodes).map((node) => node.concept)).toEqual(IDS)
  })
})

describe('how a shape of the pack "Business apps" is drawn', () => {
  it('is the tile of the tile maker in its colour, with a white mark of its own that no other of the pack has', () => {
    const butTheMark = (artwork: ReturnType<typeof packArtwork>) => artwork && { ...artwork, elements: artwork.elements.filter((element) => element.role !== 'mark') }
    const marks = IDS.map((id) => {
      const tile = packArtwork(`tiles/${id}`)
      expect(butTheMark(tile), id).toEqual(butTheMark(parseArtwork(fallbackTile(conceptById(id)!) as string).artwork))
      const mark = tile?.elements.filter((element) => element.role === 'mark') ?? []
      expect(mark.length, id).toBeGreaterThan(0)
      expect(new Set(mark.map((element) => element.stroke)), id).toEqual(new Set(['#ffffff']))
      return JSON.stringify(mark.map((element) => element.geometry))
    })
    expect(new Set(marks).size).toBe(IDS.length)
  })

  it('has a colour on which white words are read', () => {
    for (const [id, , fill] of SHAPES) expect(contrast('#ffffff', fill), id).toBeGreaterThanOrEqual(4.5)
  })

  it('shows that tile in every icon set, so that a product is known by its mark in each, and is a rounded box in Classic shapes', () => {
    const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')
    expect(others.length).toBeGreaterThan(0)
    for (const [id, , fill] of SHAPES) {
      const spec = conceptById(id)!
      for (const set of others) expect(packArtwork(`${set}/${id}`), `${id} in ${set}`).toEqual(packArtwork(`tiles/${id}`))
      expect(conceptLook(spec, 'classic'), id).toMatchObject({ kind: 'roundedBox', style: { fill } })
    }
  })

  it('has a sign that no other shape of Architecture names', () => {
    const signs = IDS.map((id) => conceptById(id)?.glyph)
    expect(new Set(signs).size).toBe(IDS.length)
    const others = CONCEPTS.filter((spec) => spec.group === 'Architecture' && !IDS.includes(spec.id)).map((spec) => spec.glyph)
    expect(signs.filter((sign) => sign === undefined || others.includes(sign))).toEqual([])
  })
})
