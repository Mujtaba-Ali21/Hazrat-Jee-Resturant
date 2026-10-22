/**
 * The picture of a menu item: its photo if this device has it, otherwise the
 * built-in drawing, otherwise the first letter of its name on a coloured tile.
 */
import { useEffect, useState } from 'react';
import type { Item } from '../../core/types';
import { photoUrl } from '../../data/photos';
import { FOOD_ART } from '../art/food';

export function FoodArt({ art, className = '' }: { art: string; className?: string }) {
  const svg = FOOD_ART[art];
  if (!svg) return null;
  return <svg className={`food ${className}`} viewBox="0 0 200 150" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function FoodImage({ item, className = '' }: { item: Pick<Item, 'nameEn' | 'photoId' | 'art'>; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (item.photoId) photoUrl(item.photoId).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [item.photoId]);

  if (url) return <img className={`photo-img ${className}`} src={url} alt="" draggable={false} />;
  if (item.art && FOOD_ART[item.art]) return <FoodArt art={item.art} className={className} />;
  const letter = (item.nameEn.trim()[0] ?? '?').toUpperCase();
  return (
    <div className={`letter ${className}`} aria-hidden="true">
      {letter}
    </div>
  );
}
