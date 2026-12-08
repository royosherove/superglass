import { brokenBySize } from '../art/imageText'

/**
 * The picture of an address as an export draws it: loaded and decoded. Null where this browser decodes no
 * picture by itself, where the picture does not load or decode, and for a photo of more pixels than a page
 * draws (src/art/imageText.ts). That is asked once the browser has read the photo's size and before it decodes
 * a pixel, for the kinds of photo whose bytes are not read here.
 */
export async function decodedPicture(address: string): Promise<HTMLImageElement | null> {
  const picture = new Image()
  if (typeof picture.decode !== 'function') return null
  const loaded = await new Promise<boolean>((resolve) => {
    picture.onload = () => resolve(true)
    picture.onerror = () => resolve(false)
    picture.src = address
  })
  if (!loaded || brokenBySize(address, { width: picture.naturalWidth, height: picture.naturalHeight })) return null
  try {
    await picture.decode()
    return picture
  } catch {
    return null
  }
}
