import { getPayload } from 'payload'
import config from '@payload-config'
import { notFound } from 'next/navigation'
import Image from 'next/image'
import type { Metadata } from 'next'
import { LinkJSXConverter, RichText } from '@payloadcms/richtext-lexical/react'
import { internalDocToHref } from '@/lib/lexical-internal-link'
import { mediaUrl } from '@/lib/media-url'
import { Suspense } from 'react'
import { buildMetadata } from '@/lib/metadata'

export const dynamic = 'force-dynamic'


interface Props { params: Promise<{ slug: string }> }

async function getBlogPost(slug: string) {
  try {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({ collection: 'blog-posts', where: { slug: { equals: slug } }, limit: 1, depth: 1, overrideAccess: true })
    return docs[0] ?? null
  } catch {
    return null
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const post = await getBlogPost(slug)
  if (!post) return { title: 'Блог — Sons of Mountains' }
  const heroImage = post.heroImage as { url?: string | null } | null
  const meta = (post as any).meta as { title?: string; description?: string; image?: { url?: string | null }; keywords?: string } | null
  return buildMetadata({
    title: meta?.title ?? post.title,
    description: meta?.description ?? (post as any).excerpt ?? undefined,
    slug: `blog/${slug}`,
    image: meta?.image?.url ?? heroImage?.url ?? undefined,
    keywords: meta?.keywords ?? undefined,
  })
}

async function BlogPostContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const post = await getBlogPost(slug)
  if (!post) notFound()

  const heroImage = post.heroImage as { url?: string | null; alt: string } | null

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    url: `${process.env.NEXT_PUBLIC_SERVER_URL ?? 'https://sonsofmountains.com'}/blog/${slug}`,
    ...(mediaUrl(heroImage?.url) && { image: mediaUrl(heroImage!.url) }),
    datePublished: (post as any).createdAt,
    dateModified: (post as any).updatedAt,
    author: post.author ? { '@type': 'Person', name: post.author } : { '@type': 'Organization', name: 'Sons of Mountains' },
    publisher: {
      '@type': 'Organization',
      name: 'Sons of Mountains',
      url: process.env.NEXT_PUBLIC_SERVER_URL ?? 'https://sonsofmountains.com',
    },
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <article className="pt-24 pb-20 px-6 min-h-screen">
        <div className="max-w-3xl mx-auto">
          {mediaUrl(heroImage?.url) && (
            <div className="relative aspect-video rounded-lg overflow-hidden mb-8">
              <Image src={mediaUrl(heroImage!.url)!} alt={heroImage!.alt} fill priority quality={88} className="object-cover" sizes="(max-width: 768px) 100vw, 768px" />
            </div>
          )}
          <h1 className="text-4xl md:text-5xl font-bold mb-4 leading-tight">{post.title}</h1>
          <div className="flex items-center gap-4 text-sm text-white/40 mb-10 pb-8 border-b border-white/10">
            {post.author && <span>{post.author}</span>}
            {post.readingTime && <span>{post.readingTime} мин. четене</span>}
          </div>
          {post.content && (
            <div className="blog-content">
              <RichText
                data={post.content as Parameters<typeof RichText>[0]['data']}
                converters={({ defaultConverters }) => ({
                  ...defaultConverters,
                  ...LinkJSXConverter({ internalDocToHref }),
                })}
              />
            </div>
          )}
        </div>
      </article>
    </>
  )
}

export default function BlogPostPage({ params }: Props) {
  return (
    <Suspense>
      <BlogPostContent params={params} />
    </Suspense>
  )
}
