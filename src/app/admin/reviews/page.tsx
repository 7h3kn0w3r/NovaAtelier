'use client';

/** Admin: review moderation queue. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Star, BadgeCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, errorMessage } from '@/lib/api-client';
import { formatDate } from '@/lib/site';

type AdminReview = {
  id: string; rating: number; title: string | null; body: string; status: string;
  isVerifiedPurchase: boolean; createdAt: string;
  author: string; authorEmail: string;
  product: { name: string; slug: string };
};

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [status, setStatus] = useState('PENDING');
  const [loading, setLoading] = useState(true);

  const load = async (targetStatus = status) => {
    setLoading(true);
    try {
      const res = await api.get<AdminReview[]>(`/admin/reviews?status=${targetStatus}&pageSize=20`);
      setReviews(res.data);
      setStatus(targetStatus);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load('PENDING');   }, []);

  const moderate = async (id: string, next: string) => {
    try {
      await api.patch(`/admin/reviews/${id}/status`, { status: next });
      setReviews((prev) => prev.filter((r) => r.id !== id));
      toast.success(next === 'APPROVED' ? 'Review approved & published' : 'Review rejected');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Reviews</h1>
          <p className="mt-1 text-sm text-muted-foreground">Verified purchases publish instantly; others wait here.</p>
        </div>
        <Select value={status} onValueChange={(v) => load(v)}>
          <SelectTrigger className="w-40" aria-label="Filter reviews by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="PENDING">Pending</SelectItem>
            <SelectItem value="APPROVED">Approved</SelectItem>
            <SelectItem value="REJECTED">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </header>

      {loading ? (
        <div className="flex h-48 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…</div>
      ) : reviews.length === 0 ? (
        <div className="border p-12 text-center text-sm text-muted-foreground">
          No {status.toLowerCase()} reviews.
        </div>
      ) : (
        <ul className="space-y-4">
          {reviews.map((review) => (
            <li key={review.id} className="border p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex gap-0.5" aria-label={`${review.rating} of 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} className={`h-3.5 w-3.5 ${n <= review.rating ? 'fill-accent text-accent' : 'text-muted-foreground/30'}`} />
                      ))}
                    </span>
                    {review.isVerifiedPurchase && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-accent"><BadgeCheck className="h-3.5 w-3.5" /> verified</span>
                    )}
                    {review.title && <span className="font-display text-lg">{review.title}</span>}
                  </div>
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{review.body}</p>
                  <p className="mt-3 text-xs text-muted-foreground/70">
                    {review.author} ({review.authorEmail}) on{' '}
                    <Link href={`/products/${review.product.slug}`} className="hover:text-accent">{review.product.name}</Link> · {formatDate(review.createdAt)}
                  </p>
                </div>
                {review.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <Button size="sm" className="h-8 text-xs" onClick={() => moderate(review.id, 'APPROVED')}>Approve</Button>
                    <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => moderate(review.id, 'REJECTED')}>Reject</Button>
                  </div>
                )}
                {review.status !== 'PENDING' && (
                  <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => moderate(review.id, 'PENDING')}>Back to pending</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
