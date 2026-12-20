import { ownPicture } from './auth';

const ISSUER = 'https://id.example.com/shop/';

describe('ownPicture', () => {
  it("keeps a picture that the sign-in service serves itself, by its whole address or from the service's root", () => {
    expect(ownPicture('https://id.example.com/pictures/7?v=2', ISSUER)).toBe('https://id.example.com/pictures/7?v=2');
    expect(ownPicture('/pictures/7', ISSUER)).toBe('https://id.example.com/pictures/7');
  });

  it("drops any other: the page's policy would not let it in", () => {
    for (const address of ['https://pictures.example.net/7', 'http://id.example.com/7', 'javascript:alert(1)', '', null, undefined, 7]) {
      expect(ownPicture(address, ISSUER)).toBeNull();
    }
  });
});
