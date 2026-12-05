import { describe, expect, it } from 'vitest';
import { extractDeckUrlId, resolveDeckRedirect } from './redirect';

const ROUTES = {
  '7fv1rpbe': '/why-write-tests-7fv1rpbe',
  'r4xz5fxs': '/when-to-write-tests-r4xz5fxs',
} as const;

describe('extractDeckUrlId', () => {
  it('extracts id from bare id path', () => {
    expect(extractDeckUrlId('/7fv1rpbe')).toBe('7fv1rpbe');
    expect(extractDeckUrlId('/7FV1RPBE')).toBe('7fv1rpbe');
  });

  it('extracts id from slugged path', () => {
    expect(extractDeckUrlId('/old-slug-7fv1rpbe')).toBe('7fv1rpbe');
    expect(extractDeckUrlId('/a-very-old-name-R4XZ5FXS/')).toBe('r4xz5fxs');
  });

  it('returns null for nested or malformed paths', () => {
    expect(extractDeckUrlId('/')).toBeNull();
    expect(extractDeckUrlId('/nested/old-7fv1rpbe')).toBeNull();
    expect(extractDeckUrlId('/nope')).toBeNull();
  });
});

describe('resolveDeckRedirect', () => {
  it('returns 308 redirect for mismatched slug or bare id', () => {
    expect(resolveDeckRedirect('/old-name-7fv1rpbe', ROUTES)).toEqual({
      status: 308,
      location: '/why-write-tests-7fv1rpbe',
    });

    expect(resolveDeckRedirect('/7fv1rpbe', ROUTES)).toEqual({
      status: 308,
      location: '/why-write-tests-7fv1rpbe',
    });

    expect(resolveDeckRedirect('/7FV1RPBE', ROUTES)).toEqual({
      status: 308,
      location: '/why-write-tests-7fv1rpbe',
    });
  });

  it('returns null when pathname already matches the target path', () => {
    expect(resolveDeckRedirect('/why-write-tests-7fv1rpbe', ROUTES)).toBeNull();
  });

  it('returns null for unknown ids, missing paths, or prototype keys', () => {
    expect(resolveDeckRedirect('/nope-00000000', ROUTES)).toBeNull();
    expect(resolveDeckRedirect('/nope', ROUTES)).toBeNull();
    expect(resolveDeckRedirect('/toString', ROUTES)).toBeNull();
    expect(resolveDeckRedirect('/__proto__', ROUTES)).toBeNull();
  });
});
