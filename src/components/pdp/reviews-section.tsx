'use client';

/** Product reviews list + write-a-review form (verified-purchase aware). */
import { useState } from 'react';
import Link from 'next/link';
import { Star, BadgeCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, errorMessage } from '@/lib/api-client';
import { formatDate } from '@/lib/site';
import { useStoreSession } from '@/components/store/session-provider';

export type ReviewItem = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  isVerifiedPurchase: boolean;
  authorName: string;
  createdAt: string;
};

export function ReviewsSection({
  productId,
  productName,
  initialReviews,
  total,
  ratingAvg,
}: {
  productId: string;
  productName: string;
  initialReviews: ReviewItem[];
  total: number;
  ratingAvg: number | null;
}) {
  const { user } = useStoreSession();
  const [reviews, setReviews] = useState(initialReviews);
  const [writing, setWriting] = useState(false);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const alreadyReviewed = reviews.some((r) => user && r.authorName === user.name);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) {
      toast.info('Choose a star rating');
      return;
    }
    if (body.trim().length < 10) {
      toast.info('Tell us a little more — at least 10 characters');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{
        status: string;
        isVerifiedPurchase: boolean;
        message: string;
      }>('/reviews', { productId, rating, title: title.trim() || undefined, body: body.trim() });
      toast.success(res.data.message);
      setWriting(false);
      setRating(0);
      setTitle('');
      setBody('');
      // optimistic: show own review in pending state
      if (res.data.status === 'APPROVED') {
        setReviews((prev) => [
          {
            id: `local-${Date.now()}`,
            rating,
            title: title.trim() || null,
            body: body.trim(),
            isVerifiedPurchase: res.data.isVerifiedPurchase,
            authorName: user?.name ?? 'You',
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="border-t py-12" aria-label={`Reviews for ${productName}`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl">
            Reviews {ratingAvg != null && <span className="text-muted-foreground">· {ratingAvg.toFixed(1)} / 5</span>}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {total > 0 ? `${total} verified shopper ${total === 1 ? 'review' : 'reviews'}` : 'No reviews yet — be the first'}
          </p>
        </div>
        {user && !alreadyReviewed && !writing && (
          <Button variant="outline" onClick={() => setWriting(true)}>Write a review</Button>
        )}
        {!user && (
          <Button variant="outline" asChild>
            <Link href="/login">Sign in to review</Link>
          </Button>
        )}
      </div>

      {writing && (
        <form onSubmit={submit} className="mt-8 max-w-2xl space-y-5 border p-6" aria-label="Review form">
          <div>
            <Label className="label-micro">Your rating</Label>
            <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} star${n > 1 ? 's' : ''}`}
                  onMouseEnter={() => setHover(n)}
                  onMouseLeave={() => setHover(0)}
                  onClick={() => setRating(n)}
                  className="p-1"
                >
                  <Star
                    className={`h-6 w-6 transition-colors ${
                      (hover || rating) >= n ? 'fill-accent text-accent' : 'text-muted-foreground/40'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label htmlFor="review-title">Title (optional)</Label>
            <Input id="review-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="mt-1.5" />
          </div>
          <div>
            <Label htmlFor="review-body">Your review</Label>
            <Textarea
              id="review-body"
              required
              minLength={10}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={`How does the ${productName} fit, feel and wear?`}
              className="mt-1.5 min-h-32"
            />
          </div>
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              Verified purchases publish instantly; other reviews are moderated first.
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setWriting(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Submit review
              </Button>
            </div>
          </div>
        </form>
      )}

      {reviews.length > 0 && (
        <div className="mt-10 grid gap-8 sm:grid-cols-2">
          {reviews.map((review) => (
            <article key={review.id} className="border-b pb-6">
              <div className="flex items-center gap-1" aria-label={`${review.rating} out of 5 stars`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} className={`h-3.5 w-3.5 ${n <= review.rating ? 'fill-accent text-accent' : 'text-muted-foreground/30'}`} />
                ))}
                {review.isVerifiedPurchase && (
                  <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                    <BadgeCheck className="h-3.5 w-3.5" /> Verified purchase
                  </span>
                )}
              </div>
              {review.title && <h3 className="font-display mt-2.5 text-lg leading-snug">{review.title}</h3>}
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{review.body}</p>
              <p className="mt-3 text-xs text-muted-foreground/70">
                {review.authorName} · {formatDate(review.createdAt)}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
