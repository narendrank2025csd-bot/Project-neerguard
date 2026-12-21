import { describe, expect, it } from 'vitest';
import en from '../../src/i18n/en.json';
import ta from '../../src/i18n/ta.json';

function collectLeafKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...collectLeafKeys(value as Record<string, unknown>, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys.sort();
}

function getValueAtPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((current, part) => {
    if (current && typeof current === 'object') {
      return (current as Record<string, unknown>)[part];
    }
    return undefined;
  }, obj);
}

describe('i18n EN / TA dictionary parity', () => {
  it('maintains identical key sets between English and Tamil', () => {
    const enKeys = collectLeafKeys(en as Record<string, unknown>);
    const taKeys = collectLeafKeys(ta as Record<string, unknown>);
    expect(taKeys).toEqual(enKeys);
  });

  it('contains non-empty strings for every English and Tamil key', () => {
    const keys = collectLeafKeys(en as Record<string, unknown>);
    for (const key of keys) {
      const enVal = getValueAtPath(en as Record<string, unknown>, key);
      const taVal = getValueAtPath(ta as Record<string, unknown>, key);
      expect(typeof enVal, `en:${key}`).toBe('string');
      expect((enVal as string).trim().length, `en:${key}`).toBeGreaterThan(0);
      expect(typeof taVal, `ta:${key}`).toBe('string');
      expect((taVal as string).trim().length, `ta:${key}`).toBeGreaterThan(0);
    }
  });
});
