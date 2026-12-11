import type { Illustration } from '../content/schema'

export function loadIllustration(image: HTMLImageElement, { src, srcset, sizes }: Illustration) {
  if (sizes) image.sizes = sizes
  if (srcset) image.srcset = srcset
  image.src = new URL(src, new URL(import.meta.env.BASE_URL, document.baseURI)).href
}

export function createIllustration(illustration: Illustration, first: boolean, defer = false) {
  const { alt, intrinsicWidth, intrinsicHeight } = illustration
  const image = new Image(intrinsicWidth, intrinsicHeight)
  image.alt = alt
  image.decoding = 'async'
  image.loading = first ? 'eager' : 'lazy'
  if (first) image.fetchPriority = 'high'
  if (!defer) loadIllustration(image, illustration)
  return image
}
