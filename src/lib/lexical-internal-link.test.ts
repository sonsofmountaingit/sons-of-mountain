import assert from 'node:assert/strict'
import type { SerializedLinkNode } from '@payloadcms/richtext-lexical'
import { internalDocToHref } from './lexical-internal-link'

const link = (relationTo: string, slug: string) => ({
  fields: { doc: { relationTo, value: { id: 'test-id', slug } }, linkType: 'internal', newTab: false },
}) as unknown as SerializedLinkNode

assert.equal(internalDocToHref({ linkNode: link('blog-posts', 'pirin-planina') }), '/blog/pirin-planina')
assert.equal(internalDocToHref({ linkNode: link('pages', 'about') }), '/about')
assert.equal(internalDocToHref({ linkNode: link('pages', 'shop') }), '/shop')
assert.equal(internalDocToHref({ linkNode: link('destinations', 'rila') }), '/destinations/rila')
assert.equal(internalDocToHref({ linkNode: link('trips', 'dolomites') }), '/trips/dolomites')
assert.equal(internalDocToHref({ linkNode: link('programs', 'yoga') }), '/programs/yoga')
assert.equal(internalDocToHref({ linkNode: link('products', 'map') }), '/shop/products/map')
assert.equal(internalDocToHref({ linkNode: link('bundles', 'gear') }), '/shop/bundles/gear')
