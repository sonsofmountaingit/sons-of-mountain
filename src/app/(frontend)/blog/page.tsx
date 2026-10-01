import { getPayload } from 'payload'
import config from '@payload-config'
import Link from 'next/link'
import Image from 'next/image'
import type { Metadata } from 'next'
import { mediaUrl } from '@/lib/media-url'
import { unstable_cache } from 'next/cache'
import { Suspense } from 'react'
import { BlogHeroBlock } from '@/components/blocks/blog/BlogHeroBlock'
import { PuckRender } from '@/components/blocks/PuckRender'
import type { Data } from '@puckeditor/core'
import { buildStaticMetadata } from '@/lib/metadata'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticMetadata('/blog', {
    title: 'Блог — Sons of Mountains',
    description: 'Статии, съвети и истории за пътуване от екипа на Sons of Mountains. Вдъхнови се за следващото си приключение.',
  })
}

const getBlogPage = unstable_cache(
  async () => {
    try {
      const payload = await getPayload({ config })
      return await payload.findGlobal({ slug: 'blog-page', depth: 0, overrideAccess: true })
    } catch { return null }
  },
  ['blog-page-global'],
  { tags: ['blog-page'], revalidate: false },
)

const PAGE_SIZE = 10

const getPosts = async (page: number) => {
  const payload = await getPayload({ config })
  const { docs, totalPages } = await payload.find({ collection: 'blog-posts', limit: PAGE_SIZE, page, sort: '-createdAt', overrideAccess: true })
  return { docs, totalPages }
}

async function BlogContent({ page }: { page: number }) {
  let posts: any[] = []
  let totalPages = 1
  try { ({ docs: posts, totalPages } = await getPosts(page)) } catch {}

  return (
    <>
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {posts.map((post) => {
        const heroImage = post.heroImage as { url?: string | null; alt: string } | null
        return (
          <Link key={post.id} href={`/blog/${post.slug}`} className="group block">
            {mediaUrl(heroImage?.url) && (
              <div className="relative aspect-video rounded-lg overflow-hidden mb-4">
                <Image src={mediaUrl(heroImage!.url)!} alt={heroImage!.alt} fill quality={80} className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" />
              </div>
            )}
            <h2 className="text-xl font-semibold mb-2 group-hover:text-white/80 transition-colors">{post.title}</h2>
            {post.excerpt && <p className="text-sm text-white/50 leading-relaxed">{post.excerpt}</p>}
            {post.readingTime && <p className="text-xs text-white/30 mt-2">{post.readingTime} мин. четене</p>}
          </Link>
        )
      })}
    </div>
    {totalPages > 1 && (
      <nav className="flex items-center justify-center gap-2 mt-10">
        {page > 1 && (
          <Link href={`/blog?page=${page - 1}`} className="px-3 py-2 text-sm rounded-lg border border-white/10 hover:border-white/30 transition-colors">← Назад</Link>
        )}
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
          <Link key={p} href={`/blog?page=${p}`} aria-current={p === page ? 'page' : undefined} className={`px-3 py-2 text-sm rounded-lg border transition-colors ${p === page ? 'border-white/40 text-white' : 'border-white/10 hover:border-white/30 text-white/60'}`}>
            {p}
          </Link>
        ))}
        {page < totalPages && (
          <Link href={`/blog?page=${page + 1}`} className="px-3 py-2 text-sm rounded-lg border border-white/10 hover:border-white/30 transition-colors">Напред →</Link>
        )}
      </nav>
    )}
    </>
  )
}

export default async function BlogPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page: pageParam } = await searchParams
  const page = Math.max(1, parseInt(pageParam ?? '1', 10) || 1)
  const d = (await getBlogPage()) as any
  const puckData = d?.puckData as Data | null | undefined

  if (puckData?.content?.length) {
    return <PuckRender data={puckData} />
  }

  const { docs: posts } = await getPosts(page)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Блог — Sons of Mountains',
    url: `${process.env.NEXT_PUBLIC_SERVER_URL ?? 'https://sonsofmountains.com'}/blog`,
    itemListElement: posts.slice(0, 20).map((post: any, i: number) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'BlogPosting',
        name: post.title,
        url: `${process.env.NEXT_PUBLIC_SERVER_URL ?? 'https://sonsofmountains.com'}/blog/${post.slug}`,
      },
    })),
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="min-h-screen pb-20">
        <BlogHeroBlock heading={d?.heading} subheading={d?.subheading} />
        <div className="pt-4 pb-20 px-6">
          <div className="max-w-[1440px] mx-auto">
            <Suspense>
              <BlogContent page={page} />
            </Suspense>
          </div>
        </div>
      </div>
    </>
  )
}
