/**
 * Big number keys – used for the PIN and for typing the cash the customer gave.
 * (Our own keys instead of the phone keyboard: bigger, and nothing jumps around.)
 */
import { buzz } from '../../platform/device';
import { Icon } from './Icon';

export function Keypad({ onKey, extra = '' }: { onKey: (k: string) => void; extra?: '' | '00' }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', extra, '0', 'del'];
  return (
    <div className="keypad">
      {keys.map((k, i) =>
        k === '' ? (
          <span key={i} />
        ) : (
          <button
            key={i}
            type="button"
            className={`key ${k === 'del' ? 'del' : ''}`}
            aria-label={k === 'del' ? 'Delete' : k}
            onClick={() => {
              buzz('tap');
              onKey(k);
            }}
          >
            {k === 'del' ? <Icon name="backspace" size={26} /> : k}
          </button>
        ),
      )}
    </div>
  );
}
