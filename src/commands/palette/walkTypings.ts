/**
 * The typings ./walk.test.ts asks: the ways of saying "the layer above", "the layer below", "the next layer" and
 * "the previous layer" that it can put together, and the ones two looks at the list typed. GENERATED, so that no
 * wording here is one a rule was written for: a rule that lists its wordings has an end, and twice the fault was
 * one word past it ("layer next", then "the next layer"). No import: the file is words.
 */

/** A layer, one and several; "storey" is a keyword of the rows that walk and of the rows that add. */
const A_LAYER = ['layer', 'layers', 'storey']
/** Where the layer is, from the one in hand. */
const WHERE = ['above', 'below', 'next', 'previous', 'up', 'down', 'upper', 'lower']
/** What a person says first: nothing, an article, "this" and "my", the words of going there, and the two that ask for a new one. */
const BEFORE = ['', 'a', 'an', 'the', 'this', 'my', 'go', 'to', 'go to', 'go to the', 'to the', 'up', 'down', 'new', 'add']
/** The small words between the two: "up a layer", "next the layer". */
const BETWEEN = ['a', 'an', 'the', 'this', 'my', 'one']

/** What the two looks at the list's second cut typed about layers (25 November), as they typed it. */
const THE_LOOKS = [
  'the layer above|the layer below|the next layer|the previous layer|go to the layer above|go to the layer below|go to layer above|go to layer below',
  'go to the next layer|go to next layer|go to the previous layer|go to previous layer|go to above layer|go up a layer|go down a layer|up a layer|down a layer',
  'up one layer|down one layer|one layer up|one layer down|layer up|layer down|upper layer|lower layer|layer above this|to the layer above|to the next layer',
  'move to the layer above|move to next layer|switch to the layer above|switch to next layer|switch layer|next layer up|next layer down|previous layer please',
  'layer over|layer under|layer on top|above this layer|below this layer|layers above|layers below|abov layer|layer abov',
  'ABOVE LAYER|Above Layer|above  layer|above-layer|laye above|lay above|layer ab|above la|above lay|abo la|ab la|ab layer|next lay|nxt layer|prev layer|layer prev',
  'layer n|layer p|layer ne|layer pre|previous lay|layer forward|layer back|forward layer|back layer|following layer|layer after|layer before|upstairs|downstairs',
  'floor above|floor below|next floor|previous floor|level above|level below|next level|previous level|storey above|above floor|above level|below level',
  'layer above layer|above above|next next layer|the layer next|the layer previous|the prev layer|the above layer|the below layer|to next layer|to previous layer',
  'next layer please|next layers|previous layers|layers next|layers previous|my next layer|this next layer|next layer above|previous layer below|next the layer',
  'up layer|up the layer|up a level|up a floor|up a storey|down a level|down a floor|move up a layer|step up a layer|go above|go below|go up|go down|one above',
  'one below|above please|above this|above one|layer above please|storey below|storeys above|a storey|a storey above|store above|the store above|next store',
  'next storey|the next storey|the next floor|the next level|the next tier|previous storey|upper storey|a layer|a store|a floor|a level|a tier|a new layer|a la|a l',
  'a above|an above layer|a layer above|a layer below|a below|a below layer|a next layer|a layer next|a previous layer|a layer previous|the layer',
].flatMap((line) => line.split('|'))

/** The words of a typing a space apart, the empty ones left out. */
const said = (...words: string[]): string => words.filter((word) => word !== '').join(' ')

/** Every typing of the walk, each once: the two words in both orders, alone, after each first word, with a small word between, and said twice. */
export function walkTypings(): string[] {
  const generated = WHERE.flatMap((where) => [
    ...BEFORE.flatMap((before) => [said(before, where), ...A_LAYER.flatMap((layer) => [said(before, where, layer), said(before, layer, where)])]),
    ...BETWEEN.flatMap((between) => A_LAYER.map((layer) => said(where, between, layer))),
    ...A_LAYER.flatMap((layer) => [said(where, where, layer), said(layer, where, layer)]),
    said(where, where),
  ])
  const alone = BEFORE.flatMap((before) => A_LAYER.map((layer) => said(before, layer)))
  return [...new Set([...generated, ...alone, ...THE_LOOKS])]
}
