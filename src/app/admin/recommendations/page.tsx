'use client';

/** Admin: recommendation analytics + rebuild controls. */
import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, Sigma } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, errorMessage } from '@/lib/api-client';

type Analytics = {
  windowDays: number;
  impressions: number;
  clicks: number;
  ctr: number | null;
  wishlistAdds: number;
  cartAdds: number;
  purchases: number;
  conversion: number | null;
  catalogCoverage: number | null;
  recommendationDiversity: number | null;
  slots: { slot: string; impressions: number; clicks: number; purchases: number; ctr: number | null; conversion: number | null }[];
  methodology: Record<string, string>;
  offlinePrecisionRecall?: { precision: number | null; recall: number | null; usersEvaluated: number; k: number } | null;
};

export default function AdminRecommendationsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [days, setDays] = useState(30);
  const [rebuilding, setRebuilding] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [offline, setOffline] = useState<Analytics['offlinePrecisionRecall']>(null);

  const load = async (targetDays = days) => {
    try {
      const res = await api.get<Analytics>(`/admin/recommendation-analytics?days=${targetDays}`);
      setData(res.data);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  useEffect(() => { load(30);   }, []);

  const rebuild = async () => {
    setRebuilding(true);
    try {
      const res = await api.post<{ pairsKept: number; interactionsConsidered: number; durationMs: number }>('/admin/recommendations/rebuild');
      toast.success(`Rebuilt: ${res.data.pairsKept} similarity pairs from ${res.data.interactionsConsidered} interactions (${res.data.durationMs}ms)`);
      load(days);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRebuilding(false);
    }
  };

  const runEvaluation = async () => {
    setEvaluating(true);
    try {
      const res = await api.get<Analytics>(`/admin/recommendation-analytics?days=${days}&evaluate=true`);
      setOffline(res.data.offlinePrecisionRecall ?? null);
      if (res.data.offlinePrecisionRecall?.precision == null) {
        toast.info('No positive test interactions in the window to evaluate against');
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setEvaluating(false);
    }
  };

  if (!data) {
    return <div className="flex h-64 items-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading analytics…</div>;
  }

  const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(2)}%`);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Recommendation engine</h1>
          <p className="mt-1 text-sm text-muted-foreground">Live engagement metrics for the hybrid recommender.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={String(days)} onValueChange={(v) => { setDays(Number(v)); load(Number(v)); }}>
            <SelectTrigger className="w-32" aria-label="Analytics window">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[7, 30, 90].map((d) => (
                <SelectItem key={d} value={String(d)}>{d} days</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={rebuild} disabled={rebuilding}>
            {rebuilding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Rebuild similarity
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Metric label="Impressions" value={String(data.impressions)} sub={`last ${data.windowDays} days`} />
        <Metric label="CTR" value={pct(data.ctr)} sub={`${data.clicks} clicks`} />
        <Metric label="Conversion" value={pct(data.conversion)} sub={`${data.purchases} attributed purchases`} />
        <Metric label="Catalogue coverage" value={pct(data.catalogCoverage)} sub="products recommended / active" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="border p-6" aria-label="Per-slot performance">
          <h2 className="font-display text-lg">Per-slot performance</h2>
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="pb-2 font-normal">Slot</th>
                <th className="pb-2 text-right font-normal">Impr.</th>
                <th className="pb-2 text-right font-normal">Clicks</th>
                <th className="pb-2 text-right font-normal">CTR</th>
                <th className="pb-2 text-right font-normal">Conv.</th>
              </tr>
            </thead>
            <tbody>
              {data.slots.map((s) => (
                <tr key={s.slot} className="border-b last:border-b-0">
                  <td className="py-2.5 capitalize">{s.slot.replace(/_/g, ' ')}</td>
                  <td className="py-2.5 text-right">{s.impressions}</td>
                  <td className="py-2.5 text-right">{s.clicks}</td>
                  <td className="py-2.5 text-right">{pct(s.ctr)}</td>
                  <td className="py-2.5 text-right">{pct(s.conversion)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="border p-6" aria-label="Offline evaluation">
          <div className="flex items-center justify-between">
            <h2 className="font-display flex items-center gap-2 text-lg"><Sigma className="h-4 w-4 text-accent" /> Offline evaluation</h2>
            <Button variant="outline" size="sm" onClick={runEvaluation} disabled={evaluating}>
              {evaluating ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : null}
              Run precision/recall@8
            </Button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Temporal split: interactions before the cutoff train the model; wishlist/cart/purchase events
            after it are ground truth. Honest offline numbers, not vanity metrics.
          </p>
          {offline ? (
            <div className="mt-5 grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="font-display text-2xl">{offline.precision != null ? offline.precision.toFixed(2) : '—'}</p>
                <p className="label-micro mt-1 text-muted-foreground">Precision@8</p>
              </div>
              <div>
                <p className="font-display text-2xl">{offline.recall != null ? offline.recall.toFixed(2) : '—'}</p>
                <p className="label-micro mt-1 text-muted-foreground">Recall@8</p>
              </div>
              <div>
                <p className="font-display text-2xl">{offline.usersEvaluated}</p>
                <p className="label-micro mt-1 text-muted-foreground">Users evaluated</p>
              </div>
            </div>
          ) : (
            <p className="mt-5 border border-dashed p-6 text-center text-xs text-muted-foreground">
              Run the evaluation to compute precision &amp; recall.
            </p>
          )}
          <dl className="mt-6 space-y-2 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
            <div><dt className="inline font-medium">Diversity: </dt><dd className="inline">{data.methodology.diversity}</dd></div>
            <div><dt className="inline font-medium">List diversity (mean pairwise): </dt><dd className="inline">{data.recommendationDiversity ?? '—'}</dd></div>
          </dl>
        </section>
      </div>

      <section className="border p-6" aria-label="Metric definitions">
        <h2 className="font-display text-lg">How these are computed</h2>
        <dl className="mt-3 grid gap-3 text-xs leading-relaxed text-muted-foreground sm:grid-cols-2">
          {Object.entries(data.methodology).map(([key, value]) => (
            <div key={key} className="border-l-2 border-accent/40 pl-3">
              <dt className="font-medium capitalize text-foreground/80">{key.replace(/([A-Z])/g, ' $1').toLowerCase()}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="border p-5">
      <p className="label-micro text-muted-foreground">{label}</p>
      <p className="font-display mt-2 text-2xl">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
