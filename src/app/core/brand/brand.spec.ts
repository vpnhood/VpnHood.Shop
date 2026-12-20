import { initialOf, initialsOf } from './brand';

describe('initialOf', () => {
  it("is a brand's first letter, whole", () => {
    expect(initialOf('falcon VPN')).toBe('F');
    expect(initialOf(' \u{1F985} Eagle')).toBe('\u{1F985}');
    expect(initialOf('')).toBe('');
    expect(initialOf(null)).toBe('');
  });
});

describe('initialsOf', () => {
  it("is the first letters of a person's first two names", () => {
    expect(initialsOf('Sara Rahimi')).toBe('SR');
    expect(initialsOf('sara')).toBe('S');
    expect(initialsOf('Ana  Maria Lopez')).toBe('AM');
    expect(initialsOf('سارا رحیمی')).toBe('سر');
  });

  it("is of an email address's own part, where the account has no name", () => {
    expect(initialsOf('sara.rahimi@example.com')).toBe('SR');
    expect(initialsOf('sara@mail.example.com')).toBe('S');
  });
});
