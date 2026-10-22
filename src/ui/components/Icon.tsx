/**
 * <Icon name="printer" /> – draws one of the icons in icons-data.ts.
 * fill = the solid version (used for selected tabs and main buttons).
 */
import { ICONS, type IconName } from '../icons-data';

export function Icon({ name, size = 20, fill = false, className = '' }: { name: IconName; size?: number; fill?: boolean; className?: string }) {
  const path = ICONS[`${name}:${fill ? 'fill' : 'bold'}`] ?? ICONS[`${name}:bold`] ?? '';
  return (
    <svg
      className={`ic ${className}`}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="currentColor"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: path }}
    />
  );
}

