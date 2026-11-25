import type { SerializedLinkNode } from '@payloadcms/richtext-lexical'

const routePrefixes: Record<string, string> = {
  pages: '',
  'blog-posts': 'blog',
  destinations: 'destinations',
  'gallery-collections': 'gallery',
  programs: 'programs',
  bundles: 'shop/bundles',
  products: 'shop/products',
  stories: 'stories',
  trips: 'trips',
}

export function internalDocToHref({ linkNode }: { linkNode: SerializedLinkNode }): string {
  const doc = linkNode.fields.doc
  const value = doc?.value
  if (!doc || typeof value !== 'object' || value === null || Array.isArray(value) || !('slug' in value) || typeof value.slug !== 'string') {
    return linkNode.fields.url ?? '#'
  }

  const prefix = routePrefixes[doc.relationTo]
  return prefix === undefined ? linkNode.fields.url ?? '#' : `/${[prefix, value.slug].filter(Boolean).join('/')}`
}
