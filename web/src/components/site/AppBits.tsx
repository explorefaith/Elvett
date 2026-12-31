import { useState } from 'react';
import type { CatalogApp } from '../../lib/catalog';
import { initials, ratingOf } from '../../lib/catalog';
import { StarIcon } from './Icons';

export function AppIconImage({
  app,
  size = 64,
  radius,
  className = '',
}: {
  app: Pick<CatalogApp, 'name' | 'icon_url'>;
  size?: number;
  radius?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const rounded = radius ?? Math.round(size * 0.225);
  const src = app.icon_url?.trim();
  return (
    <span
      className={`as-appicon ${className}`.trim()}
      style={{ width: size, height: size, borderRadius: rounded, fontSize: Math.round(size * 0.4) }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={`${app.name} icon`}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden="true">{initials(app.name)}</span>
      )}
    </span>
  );
}

export function RatingLine({ app, compact = false }: { app: CatalogApp; compact?: boolean }) {
  const rating = ratingOf(app);
  if (!rating) return null;
  const rounded = Math.round(rating.average);
  return (
    <span className={`as-rating ${compact ? 'as-rating--compact' : ''}`.trim()} aria-label={`Rated ${rating.average.toFixed(1)} out of 5 from ${rating.count} ratings`}>
      <span className="as-rating__stars" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((star) => (
          <StarIcon key={star} size={compact ? 11 : 13} filled={star <= rounded} />
        ))}
      </span>
      <span>{rating.average.toFixed(1)}</span>
      {!compact && <span className="as-rating__count">({rating.count.toLocaleString()})</span>}
    </span>
  );
}
