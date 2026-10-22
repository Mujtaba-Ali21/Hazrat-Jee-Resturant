/**
 * A bottom sheet: slides up over the screen, the rest goes dim.
 * Closes when the dim part is tapped, with the ✕ button, or with Android's back button.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from './back';
import { Icon } from './Icon';

export function Sheet({
  open,
  onClose,
  children,
  title,
  titleUr,
  className = '',
  tall = false,
  head,
  foot,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: ReactNode;
  titleUr?: string;
  className?: string;
  /** Use most of the screen height. */
  tall?: boolean;
  /** Stays at the top while the rest scrolls. */
  head?: ReactNode;
  /** Stays at the bottom (e.g. the main button) while the rest scrolls. */
  foot?: ReactNode;
}) {
  // Keep the sheet in the page for the closing animation.
  const [shown, setShown] = useState(open);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (open) {
      setShown(true);
      setLeaving(false);
    } else if (shown) {
      setLeaving(true);
      const t = setTimeout(() => {
        setShown(false);
        setLeaving(false);
      }, 180);
      return () => clearTimeout(t);
    }
    // Only `open` matters here; `shown` is read to know whether to animate out.
  }, [open]);
  useBackHandler(open, onClose);
  if (!shown) return null;
  return createPortal(
    <div className={`sheet-root ${leaving ? 'leaving' : ''}`}>
      <div className="dim" onClick={onClose} />
      <div className={`sheet ${tall ? 'tall' : ''} ${className}`} role="dialog" aria-modal="true">
        <div className="grab" />
        {title !== undefined && (
          <div className="sheet-head">
            <div className="t">
              <b>{title}</b>
              {titleUr && <span className="ur">{titleUr}</span>}
            </div>
            <button className="xbtn" onClick={onClose} aria-label="Close">
              <Icon name="x" size={18} />
            </button>
          </div>
        )}
        {head && <div className="sheet-fixed">{head}</div>}
        <div className="sheet-body">{children}</div>
        {foot && <div className="sheet-foot">{foot}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** A simple "Are you sure?" box. */
export function Confirm({
  open,
  title,
  text,
  yes,
  danger,
  onYes,
  onNo,
}: {
  open: boolean;
  title: string;
  text?: ReactNode;
  yes: string;
  danger?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <Sheet open={open} onClose={onNo} title={title}>
      {text && <p className="muted">{text}</p>}
      <div className="row-btns">
        <button className="btn ghost" onClick={onNo}>
          Back
        </button>
        <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onYes}>
          {yes}
        </button>
      </div>
    </Sheet>
  );
}
