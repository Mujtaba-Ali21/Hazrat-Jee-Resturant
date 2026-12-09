import { describe, expect, it } from 'vitest';
import { BRAND } from '../brand';
import { forThisApp } from './licence';

describe('licence codes are for one app only', () => {
  it('takes codes with this app\'s id prefix', () => {
    expect(forThisApp({ id: `${BRAND.licencePrefix}01` })).toBe(true);
    expect(forThisApp({ id: `${BRAND.licencePrefix.toLowerCase()}02` })).toBe(true);
  });
  it('refuses codes for another Vyranium app', () => {
    const other = BRAND.licencePrefix === 'HJ-' ? 'CB-01' : 'HJ-01';
    expect(forThisApp({ id: other })).toBe(false);
    expect(forThisApp({ id: 'XX-01' })).toBe(false);
  });
  it('a code that names the app decides by the name', () => {
    expect(forThisApp({ id: 'ANY-1', a: BRAND.key })).toBe(true);
    expect(forThisApp({ id: `${BRAND.licencePrefix}01`, a: 'someotherapp' })).toBe(false);
  });
});
