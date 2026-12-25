import { firstText } from './first-text';

describe('firstText', () => {
  it('is the text itself, and the first of several where an address names a value more than once', () => {
    expect(firstText('WELCOME')).toBe('WELCOME');
    expect(firstText(['WELCOME', 'OTHER'])).toBe('WELCOME');
    expect(firstText('')).toBe('');
  });

  it('is nothing for what is no text', () => {
    for (const value of [undefined, null, 7, true, {}, [], [7, 'WELCOME']]) expect(firstText(value)).toBeUndefined();
  });
});
