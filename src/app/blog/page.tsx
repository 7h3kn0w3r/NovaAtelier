import type { Metadata } from 'next';
import Link from 'next/link';
import { apiData } from '@/lib/api';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import { formatDate } from '@/lib/site';

type Post = { id: string; title: string; slug: string; excerpt: string; coverImage: string | null; authorName: string; tags: string; readingMinutes: number; publishedAt: string };

export const metadata: Metadata = {
  title: 'The Journal — Style, Considered',
  description: 'Editorial styling guides from Nova Atelier: capsule wardrobes, streetwear maturity, smart-casual decoded and seasonal layering.',
  alternates: { canonical: '/blog' },
};

export default async function BlogIndexPage() {
  const posts = await apiData<Post[]>('/api/blog', [], { revalidate: 600 });

  return (
    <div className="container-page py-8 lg:py-12">
      <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: 'Journal', href: '/blog' }]} />
      <header className="mb-10 mt-4">
        <p className="label-micro text-muted-foreground">The Journal</p>
        <h1 className="font-display mt-2 text-3xl tracking-tight sm:text-4xl">Style, considered</h1>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
          Styling guides from our buying team — the same thinking that powers our recommendations.
        </p>
      </header>
      <div className="grid gap-10 md:grid-cols-2">
        {posts.map((post) => (
          <article key={post.id}>
            <Link href={`/blog/${post.slug}`} className="group block">
              <div className="aspect-[16/10] overflow-hidden bg-muted">
                { }
                <img
                  src={post.coverImage ?? `/images/blog/${post.slug}.svg`}
                  alt={post.title}
                  width={640}
                  height={400}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
              </div>
              <p className="label-micro mt-4 text-muted-foreground">
                {formatDate(post.publishedAt)} · {post.readingMinutes} min read
              </p>
              <h2 className="font-display mt-2 text-2xl leading-snug group-hover:underline group-hover:underline-offset-4">{post.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{post.excerpt}</p>
            </Link>
          </article>
        ))}
      </div>
    </div>
  );
}
