/**
 * The screen size the layout follows – NOT shrunk by the on-screen keyboard.
 *
 * On Android the keyboard makes the page shorter. Layout rules that looked at the page height
 * ("sideways and short = phone layout") then flipped the whole app while typing, and that
 * resize could hide the very field being typed in. The layout now follows this stable size
 * (classes on <html>), and only the sheets use the real height, so they sit above the keyboard.
 *
 *   vp-land  wider than tall          vp-h520 / vp-h700  stable height at most 520 / 700 px
 *   vp-a43   aspect ≥ 4:3             vp-a54             aspect ≥ 5:4          kb  keyboard is up
 */
type Size = { w: number; h: number };
let stable: Size = { w: 0, h: 0 };
const subs = new Set<() => void>();

const typing = () => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
};

function apply() {
  const { w, h } = stable;
  const c = document.documentElement.classList;
  c.toggle('vp-land', w > h);
  c.toggle('vp-h520', h <= 520);
  c.toggle('vp-h700', h <= 700);
  c.toggle('vp-a43', w / h >= 4 / 3);
  c.toggle('vp-a54', w / h >= 5 / 4);
  c.toggle('kb', typing() && innerHeight < stable.h - 120);
  subs.forEach((f) => f());
}

let later: ReturnType<typeof setTimeout> | undefined;

function update() {
  const w = innerWidth;
  const h = innerHeight;
  const turned = Math.abs(w - stable.w) > 60;
  clearTimeout(later);
  if (!stable.w || turned || h >= stable.h) stable = { w, h };
  else if (!typing()) {
    // Same width, shorter: almost always the keyboard. Only if nobody is typing a moment
    // later is it a real smaller window (a browser window made shorter).
    later = setTimeout(() => {
      if (!typing() && innerHeight < stable.h && Math.abs(innerWidth - stable.w) <= 60) {
        stable = { w: innerWidth, h: innerHeight };
        apply();
      }
    }, 900);
  }
  apply();
}

export function startViewport() {
  if (typeof window === 'undefined') return;
  update();
  addEventListener('resize', update);
  addEventListener('orientationchange', () => setTimeout(update, 300));
  document.addEventListener('focusout', () => setTimeout(update, 350));
  // A field that gets focus inside a sheet or page: bring it into view above the keyboard.
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement | null;
    if (!el || !(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
    setTimeout(() => {
      apply();
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 350);
  });
}

export function stableSize(): Size {
  return stable.w ? stable : { w: innerWidth, h: innerHeight };
}

export function onViewport(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}
