import JSZip from 'jszip'

const NAMED = /<p:nv(?:Sp|Pic)Pr><p:cNvPr id="\d+" name="([^"]*)"/g

/** The names of the objects on the slides of a deck, slide by slide, each slide in the order it is drawn in. */
export async function namesOnSlides(deck: Blob | Uint8Array): Promise<string[][]> {
  const zip = await JSZip.loadAsync(deck instanceof Blob ? await deck.arrayBuffer() : deck)
  const slides: string[][] = []
  for (let slide = zip.file('ppt/slides/slide1.xml'); slide; slide = zip.file(`ppt/slides/slide${slides.length + 1}.xml`)) {
    slides.push([...(await slide.async('string')).matchAll(NAMED)].map((found) => found[1]))
  }
  return slides
}
