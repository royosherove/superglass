import { describe, expect, it } from 'vitest'
import { conceptById, conceptLook, createNode } from '../model/defaults'

/**
 * What the file of a drawing held of a product's shape before Icon tiles drew its tile or its sign anew, to the
 * letter: the id of the picture, its size and its style, never the picture. Most of these tiles recall the product's
 * logo; the others say its name by a letter or a plain form, or wear the tile that came with the shape: the comment
 * over each says which. Until then the app made the tile of Jira and of
 * Linear, and the tile of Claude Code and of Claude Platform bore another sign. A new shape must still be this
 * text, so that a drawing saved before is not changed by a save and shows the tile of today.
 */
const SAVED_BEFORE: Record<string, string> = {
  'claude-code': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Claude Code","position":{"x":0,"z":0},"lift":0,"size":{"width":144,"depth":108,"height":28},"rotation":0,"style":{"fill":"#d97757","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"claude-code","art":"tiles/claude-code"}',
  'claude-platform': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Claude Platform","position":{"x":0,"z":0},"lift":0,"size":{"width":144,"depth":108,"height":28},"rotation":0,"style":{"fill":"#d97757","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"claude-platform","sim":{"delay":0.6},"art":"tiles/claude-platform"}',
  jira: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Jira","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#0c4fb3","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"jira","art":"tiles/jira"}',
  linear: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Linear","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#4f52b8","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"linear","art":"tiles/linear"}',
  notion: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Notion","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#37352f","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"notion","art":"tiles/notion"}',
  e2b: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"E2B","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#ff8800","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"e2b","art":"tiles/e2b"}',
  slack: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Slack","position":{"x":0,"z":0},"lift":0,"size":{"width":100,"depth":100,"height":30},"rotation":0,"style":{"fill":"#7b2a86","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"slack","sim":{"role":"source"},"art":"tiles/slack"}',
  teams: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Teams","position":{"x":0,"z":0},"lift":0,"size":{"width":100,"depth":100,"height":30},"rotation":0,"style":{"fill":"#5059c9","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"teams","sim":{"role":"source"},"art":"tiles/teams"}',
  telegram: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Telegram","position":{"x":0,"z":0},"lift":0,"size":{"width":100,"depth":100,"height":30},"rotation":0,"style":{"fill":"#1d93d2","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"telegram","sim":{"role":"source"},"art":"tiles/telegram"}',
  whatsapp: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"WhatsApp","position":{"x":0,"z":0},"lift":0,"size":{"width":100,"depth":100,"height":30},"rotation":0,"style":{"fill":"#128c7e","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"whatsapp","sim":{"role":"source"},"art":"tiles/whatsapp"}',
  // ClickHouse, Delta table and Iceberg table had a drawn tile from their first day: the sign alone is drawn anew.
  clickhouse: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"ClickHouse","position":{"x":0,"z":0},"lift":0,"size":{"width":88,"depth":104,"height":24},"rotation":0,"style":{"fill":"#faff69","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"clickhouse","art":"tiles/clickhouse"}',
  'delta-table': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Delta table","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#19b3c4","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"delta-table","art":"tiles/delta-table"}',
  'iceberg-table': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Iceberg table","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#8fd3f4","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"iceberg-table","art":"tiles/iceberg-table"}',
  // So had Gemini CLI, ChatGPT Desktop and VS Code with Copilot: the sign alone is drawn anew.
  'gemini-cli': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Gemini CLI","position":{"x":0,"z":0},"lift":0,"size":{"width":144,"depth":108,"height":28},"rotation":0,"style":{"fill":"#2f96e8","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"gemini-cli","art":"tiles/gemini-cli"}',
  'chatgpt-desktop': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"ChatGPT Desktop","position":{"x":0,"z":0},"lift":0,"size":{"width":150,"depth":106,"height":16},"rotation":0,"style":{"fill":"#10a37f","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"chatgpt-desktop","art":"tiles/chatgpt-desktop"}',
  'vscode-copilot': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"VS Code + Copilot","position":{"x":0,"z":0},"lift":0,"size":{"width":150,"depth":106,"height":16},"rotation":0,"style":{"fill":"#0078d4","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"vscode-copilot","art":"tiles/vscode-copilot"}',
  // So had Cursor, whose sign was a pointer: the sign alone is drawn anew.
  cursor: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Cursor","position":{"x":0,"z":0},"lift":0,"size":{"width":150,"depth":106,"height":16},"rotation":0,"style":{"fill":"#2b313c","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"cursor","art":"tiles/cursor"}',
  // Jenkins, Azure Pipelines, Azure DevOps and Databricks: the sign says the name by a letter or a plain form and recalls no logo.
  jenkins: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Jenkins","position":{"x":0,"z":0},"lift":0,"size":{"width":116,"depth":96,"height":34},"rotation":0,"style":{"fill":"#cf3a32","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"jenkins","art":"tiles/jenkins"}',
  'azure-pipelines': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Azure Pipelines","position":{"x":0,"z":0},"lift":0,"size":{"width":116,"depth":96,"height":34},"rotation":0,"style":{"fill":"#0078d4","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"azure-pipelines","art":"tiles/azure-pipelines"}',
  'azure-devops': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Azure DevOps","position":{"x":0,"z":0},"lift":0,"size":{"width":116,"depth":92,"height":30},"rotation":0,"style":{"fill":"#0078d4","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"azure-devops","art":"tiles/azure-devops"}',
  databricks: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Databricks","position":{"x":0,"z":0},"lift":0,"size":{"width":88,"depth":104,"height":24},"rotation":0,"style":{"fill":"#ff3621","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"databricks","art":"tiles/databricks"}',
  // Parquet files: the sign says what the file is, one sheet cut into columns, and recalls no logo.
  'parquet-files': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Parquet files","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#50acee","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"parquet-files","art":"tiles/parquet-files"}',
  // Strands Harness: the tile that came with its shape.
  'strands-harness': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Strands Harness","position":{"x":0,"z":0},"lift":0,"size":{"width":144,"depth":108,"height":28},"rotation":0,"style":{"fill":"#0f766e","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"strands-harness","art":"tiles/strands-harness"}',
  // OpenRouter: the sign says the name by a plain thing, a home router, and recalls no logo.
  openrouter: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"OpenRouter","position":{"x":0,"z":0},"lift":0,"size":{"width":100,"depth":100,"height":20},"rotation":0,"style":{"fill":"#5865f2","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"openrouter","sim":{"delay":0.6},"art":"tiles/openrouter"}',
  // OpenCode: the sign says the name by its two letters, o and c, and recalls no logo.
  opencode: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"OpenCode","position":{"x":0,"z":0},"lift":0,"size":{"width":144,"depth":108,"height":28},"rotation":0,"style":{"fill":"#3b4252","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"opencode","art":"tiles/opencode"}',
  // Grok Bot and Meta Muse: until the tile of each was drawn the app made it, a cloud with a general sign; the mark of each recalls the logo of its maker.
  'grok-bot': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Grok Bot","position":{"x":0,"z":0},"lift":0,"size":{"width":116,"depth":84,"height":22},"rotation":0,"style":{"fill":"#646d83","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"grok-bot","sim":{"delay":0.5},"art":"tiles/grok-bot"}',
  'meta-muse': '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Meta Muse","position":{"x":0,"z":0},"lift":0,"size":{"width":116,"depth":84,"height":22},"rotation":0,"style":{"fill":"#0668e1","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"meta-muse","sim":{"delay":0.5},"art":"tiles/meta-muse"}',
}

/** A new shape of the product in Icon tiles as a file holds it, under a name of its own that every laying shares. */
const laidToday = (concept: string): string =>
  JSON.stringify({ ...createNode({ concept, ...conceptLook(conceptById(concept)!, 'tiles'), layerId: 'a-layer' }), id: 'a-shape' })

describe('a product whose tile or sign Icon tiles has drawn anew since its shape came', () => {
  it.each(Object.keys(SAVED_BEFORE))('%s: a new shape is, in the file of a drawing, what it was before the tile was drawn', (concept) => {
    expect(laidToday(concept)).toBe(SAVED_BEFORE[concept])
  })

  it.each(Object.keys(SAVED_BEFORE))('%s: the file of a drawing names the picture and holds no part of it', (concept) => {
    expect(SAVED_BEFORE[concept]).toContain(`"art":"tiles/${concept}"`)
    expect(SAVED_BEFORE[concept]).not.toMatch(/<svg|data-role|artSvg/)
  })
})
