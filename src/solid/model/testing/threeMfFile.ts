/**
 * FOR TESTS ALONE: a 3MF that a case makes for itself: the XML of a model, written piece by piece, and the zip
 * around it.
 */
import { deflated, textBytes, zipOf } from './zipFile'
import type { Packed } from './zipFile'

/** An object's id, the twelve numbers of where it is put, where it is not put as it is, and the path of the entry it lies in, where that is another. */
export type Put = [id: number, transform?: string, path?: string]

const put = (element: string, [id, transform, path]: Put): string => `<${element} objectid="${id}"${transform ? ` transform="${transform}"` : ''}${path === undefined ? '' : ` p:path="${path}"`}/>`

/**
 * An object with a mesh of these triangles (nine numbers each), three corners written for each. `says`: more
 * attributes of the object; `paint`: what a triangle says of its colour.
 */
export function meshObject(id: number, corners: ArrayLike<number>, says = '', paint: (triangle: number) => string = () => ''): string {
  const vertices: string[] = []
  const triangles: string[] = []
  for (let at = 0; at < corners.length; at += 3) vertices.push(`<vertex x="${corners[at]}" y="${corners[at + 1]}" z="${corners[at + 2]}"/>`)
  for (let n = 0; n < corners.length / 9; n++) triangles.push(`<triangle v1="${3 * n}" v2="${3 * n + 1}" v3="${3 * n + 2}"${paint(n)}/>`)
  return `<object id="${id}" type="model"${says}><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`
}

/** An object that holds others. */
export function holdingObject(id: number, held: Put[]): string {
  return `<object id="${id}" type="model"><components>${held.map((one) => put('component', one)).join('')}</components></object>`
}

/** The XML of a model: its resources, and the items of its build. */
export function modelXml(resources: string, items: Put[]): string {
  const spaces =
    'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"'
  return `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" ${spaces}>\n <resources>${resources}</resources>\n <build>${items.map((item) => put('item', item)).join('')}</build>\n</model>\n`
}

const relations = (part: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/${part}" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`

const TYPES =
  '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'

/** The usual name of the model's entry. */
export const MODEL_PART = '3D/3dmodel.model'

/** The XML of a model as an entry of a zip, deflated. */
const modelEntry = async (name: string, model: string): Promise<Packed> => ({ name, bytes: await deflated(textBytes(model)), packing: 8 })

/** The name of an entry and the XML of the model in it. */
export type Part = [name: string, model: string]

/**
 * A 3MF whose model is this XML, as a program writes one: the kinds of its entries, its relations, and the model,
 * deflated, under `part`. `others`: more entries that hold a model, as a slicer's project file has them.
 */
export async function threeMf(model: string, part = MODEL_PART, others: Part[] = []): Promise<Blob> {
  return zipOf([
    { name: '[Content_Types].xml', bytes: textBytes(TYPES) },
    { name: '_rels/.rels', bytes: textBytes(relations(part)) },
    await modelEntry(part, model),
    ...(await Promise.all(others.map(([name, other]) => modelEntry(name, other)))),
  ])
}
