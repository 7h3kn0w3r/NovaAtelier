import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiData, apiFetch, ApiError } from '@/lib/api';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import { JsonLd, breadcrumbJsonLd } from '@/components/store/json-ld';
import { SITE, formatDate } from '@/lib/site';

type Post = {
  id: string; title: string; slug: string; excerpt: string; content: string;
  coverImage: string | null; authorName: string; tags: string; readingMinutes: number; publishedAt: string;
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await apiData<Post | null>(`/api/blog/${slug}`, null, { revalidate: 600 });
  if (!post) return { title: 'Article not found' };
  return {
    title: post.title,
    description: post.excerpt,
    alternates: { canonical: `/blog/${slug}` },
    openGraph: {
      type: 'article',
      title: post.title,
      description: post.excerpt,
      url: `${SITE.url}/blog/${slug}`,
      publishedTime: post.publishedAt,
      authors: [post.authorName],
      images: [{ url: post.coverImage ?? '/images/hero.jpg', width: 640, height: 400, alt: post.title }],
    },
  };
}

/** Minimal markdown-ish renderer for the editorial content (paragraphs + links). */
function renderContent(content: string) {
  const paragraphs = content.split(/\n\n+/);
  return paragraphs.map((para, i) => {
    const withLinks = para.split(/(\[[^\]]+\]\([^)]+\))/g).map((chunk, j) => {
      const linkMatch = chunk.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        return (
          <Link key={j} href={linkMatch[2]} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
            {linkMatch[1]}
          </Link>
        );
      }
      return <span key={j}>{chunk}</span>;
    });
    return (
      <p key={i} className="mt-6 text-[1.05rem] leading-[1.85] text-foreground/85">
        {withLinks}
      </p>
    );
  });
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let post: Post;
  try {
    const res = await apiFetch<Post>(`/api/blog/${slug}`, { revalidate: 600 });
    post = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Journal', href: '/blog' },
    { name: post.title, href: `/blog/${slug}` },
  ];

  return (
    <article className="container-page max-w-3xl py-8 lg:py-14">
      <JsonLd data={breadcrumbJsonLd(breadcrumbs)} />
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: post.title,
        description: post.excerpt,
        author: { '@type': 'Organization', name: post.authorName },
        datePublished: post.publishedAt,
        publisher: { '@type': 'Organization', name: SITE.name, logo: { '@type': 'ImageObject', url: `${SITE.url}/logo.svg` } },
        mainEntityOfPage: `${SITE.url}/blog/${post.slug}`,
      }} />
      <Breadcrumbs items={breadcrumbs} />

      <header className="mt-6">
        <p className="label-micro text-muted-foreground">
          {formatDate(post.publishedAt)} · {post.readingMinutes} min read · {post.authorName}
        </p>
        <h1 className="font-display mt-3 text-3xl leading-tight tracking-tight sm:text-5xl">{post.title}</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{post.excerpt}</p>
      </header>

      <div className="mt-8 aspect-[16/9] overflow-hidden bg-muted">
        { }
        <img src={post.coverImage ?? `/images/blog/${post.slug}.svg`} alt={post.title} width={960} height={540} className="h-full w-full object-cover" />
      </div>

      <div className="mt-2">{renderContent(post.content)}</div>

      {post.tags && (
        <footer className="mt-10 border-t pt-6">
          <p className="label-micro text-muted-foreground">Filed under</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {post.tags.split(',').map((tag) => (
              <span key={tag} className="border px-3 py-1.5 text-xs text-muted-foreground">{tag.trim()}</span>
            ))}
          </div>
        </footer>
      )}

      <div className="mt-10 border p-8 text-center">
        <p className="font-display text-2xl">Make it yours</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Take the style quiz and every recommendation on this store starts dressing like you.
        </p>
        <Link href="/style-quiz" className="mt-6 inline-block bg-primary px-6 py-3 text-sm font-medium text-primary-foreground">
          Take the style quiz
        </Link>
      </div>
    </article>
  );
}
