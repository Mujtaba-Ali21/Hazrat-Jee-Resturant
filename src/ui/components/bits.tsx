/**
 * Small building blocks used on many screens.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../../state/app';
import { useBackHandler } from './back';
import { Icon } from './Icon';

/** Urdu text (hidden when this device's language is English only). */
export function Ur({ children, className = '' }: { children?: string; className?: string }) {
  const show = useApp((s) => s.lang !== 'en');
  if (!show || !children) return null;
  return (
    <span className={`ur ${className}`} lang="ur" dir="rtl">
      {ltr(children)}
    </span>
  );
}

/**
 * Inside Urdu (right-to-left) text, phone numbers, emails, web addresses and
 * amounts must still read left to right: "+92 315 3380250" would otherwise come
 * out as "3380250 315 92+". Each such run is wrapped in invisible "left-to-right
 * isolate" marks (U+2066 … U+2069), which every browser and phone understands.
 */
const LTR_RUN = /(https?:\/\/\S+|[\w.+-]+@[\w-]+\.[\w.]+|\b[\w-]+\.(?:com|pk|net|org|app)\b\S*|\+?\d[\d\s,.\-/:]*\d|Rs\.? ?\d[\d,]*)/g;
export function ltr(text: string): string {
  return text.replace(LTR_RUN, '\u2066$1\u2069');
}

/**
 * A label in the device's language: English, Urdu, or both (English with Urdu under/next to it).
 *   <L en="Stock" ur="اسٹاک" />
 */
export function L({ en, ur, className = '' }: { en: string; ur?: string; className?: string }) {
  const lang = useApp((s) => s.lang);
  if (lang === 'ur' && ur) return <span className={`ur only ${className}`} lang="ur" dir="rtl">{ltr(ur)}</span>;
  if (lang === 'both' && ur)
    return (
      <span className={`bi ${className}`}>
        <span className="en">{en}</span>
        <span className="ur" lang="ur" dir="rtl">{ltr(ur)}</span>
      </span>
    );
  return <span className={className}>{en}</span>;
}

/** Plain text in the device's language (for placeholders, toasts): Urdu in Urdu mode, else English. */
export function useT() {
  const lang = useApp((s) => s.lang);
  return (en: string, ur?: string) => (lang === 'ur' && ur ? ltr(ur) : en);
}

/** Rupees, e.g. "Rs 1,250". */
export const rs = (n: number) => 'Rs ' + Math.round(n).toLocaleString('en-US');

/** An on/off switch. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`sw ${on ? 'on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!on);
      }}
    />
  );
}

/** Segmented buttons: pick one of a few choices. */
export function Seg<T extends string | number>({
  value,
  options,
  onChange,
  className = '',
}: {
  value: T;
  options: { value: T; label: ReactNode; ur?: string; icon?: Parameters<typeof Icon>[0]['name'] }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={`seg ${className}`} role="radiogroup">
      {options.map((o) => (
        <button
          type="button"
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={17} fill={o.value === value} />}
          {o.ur && typeof o.label === 'string' ? <L en={o.label} ur={o.ur} /> : <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

/** A labelled settings row: title + optional explanation on the left, control on the right. */
export function Row({
  title,
  ur,
  hint,
  children,
  onClick,
  chevron,
  col,
}: {
  title: ReactNode;
  ur?: string;
  hint?: ReactNode;
  children?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  /** Put the control under the text (wide controls on phones). */
  col?: boolean;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`srow ${onClick ? 'tap' : ''} ${col ? 'col' : ''}`} onClick={onClick} type={onClick ? 'button' : undefined}>
      <div className="srow-text">
        <div className="srow-title">
          <b>{title}</b>
          {ur && <Ur>{ur}</Ur>}
        </div>
        {hint && <div className="srow-hint">{hint}</div>}
      </div>
      {children}
      {chevron && <Icon name="caret-right" size={16} className="chev" />}
    </Tag>
  );
}

/** Text box with a label above it. */
export function Field({
  label,
  ur,
  value,
  onChange,
  placeholder,
  type = 'text',
  dir,
  inputMode,
  maxLength,
  autoFocus,
}: {
  label?: string;
  ur?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  dir?: 'rtl' | 'ltr';
  inputMode?: 'text' | 'numeric' | 'decimal' | 'tel' | 'url';
  maxLength?: number;
  autoFocus?: boolean;
}) {
  return (
    <label className="fl">
      {label && (
        <span className="lab">
          <span>{label}</span>
          {ur && <Ur>{ur}</Ur>}
        </span>
      )}
      <input
        className={`input ${dir === 'rtl' ? 'ur-input' : ''}`}
        value={value}
        type={type}
        dir={dir}
        inputMode={inputMode}
        maxLength={maxLength}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/**
 * Tap and press-and-hold on the same button.
 * Holding for 0.45 s calls onLong (opens the options); a normal tap calls onTap.
 * Moving the finger (scrolling) cancels both.
 */
export function usePress(onTap: () => void, onLong?: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      clear();
      if (onLong) {
        timer.current = setTimeout(() => {
          fired.current = true;
          onLong();
        }, 450);
      }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) {
        clear();
        start.current = null;
      }
    },
    onPointerUp: () => {
      clear();
      if (!fired.current && start.current) onTap();
      start.current = null;
    },
    onPointerCancel: () => {
      clear();
      start.current = null;
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // Keyboard "click" (Enter / Space) has detail 0 – treat it as a tap.
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0) onTap();
    },
  };
}

/** The small message that pops up at the bottom for a few seconds. */
export function Toast() {
  const toast = useApp((s) => s.toast);
  const [shown, setShown] = useState<typeof toast>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const t = setTimeout(() => setShown(null), toast.kind === 'error' ? 5000 : 2800);
    return () => clearTimeout(t);
  }, [toast]);
  if (!shown) return null;
  return (
    <div className={`toast ${shown.kind}`} role="status" onClick={() => setShown(null)}>
      {shown.kind === 'error' && <Icon name="warning" size={18} fill />}
      <span>{shown.text}</span>
    </div>
  );
}

/** A full-screen page opened on top of the tabs, with a Back button. */
export function Page({
  title,
  ur,
  children,
  right,
  footer,
  className = '',
}: {
  title: string;
  ur?: string;
  children: ReactNode;
  right?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const back = useApp((s) => s.back);
  useBackHandler(true, () => back());
  return (
    <div className={`page ${className}`}>
      <header className="topnav">
        <button className="back" onClick={() => back()}>
          <Icon name="caret-left" size={20} />
          <L en="Back" ur="واپس" />
        </button>
        <div className="mid">
          <b>{title}</b>
          {ur && <Ur>{ur}</Ur>}
        </div>
        <div className="r">{right}</div>
      </header>
      <div className="page-body">{children}</div>
      {footer && <div className="page-foot">{footer}</div>}
    </div>
  );
}

/** A heading above a group of settings. */
export function Section({ title, ur, children, hint }: { title: string; ur?: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="sect">
      <div className="sect-h">
        <span>{title}</span>
        {ur && <Ur>{ur}</Ur>}
      </div>
      <div className="sect-card">{children}</div>
      {hint && <div className="sect-hint">{hint}</div>}
    </section>
  );
}

/** Ticks once a second (for countdowns). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
