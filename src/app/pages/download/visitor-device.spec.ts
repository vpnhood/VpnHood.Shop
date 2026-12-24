import { visitorDevice } from './visitor-device';

const deviceOf = (userAgent: string, maxTouchPoints = 0) => visitorDevice({ userAgent, maxTouchPoints });

describe('the device a page is open on', () => {
  it('is told by what the browser says of itself', () => {
    expect(deviceOf('Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36', 5)).toBe(
      'android',
    );
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', 5)).toBe('apple');
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36')).toBe('windows');
    expect(deviceOf('Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0')).toBe('linux');
  });

  it('is an iPad where a Mac has a touch screen, which no Mac has', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15';
    expect(deviceOf(mac, 5)).toBe('apple');
    expect(deviceOf(mac)).toBeNull();
  });

  it('is none that the app is for on a Chromebook, or where the browser does not tell', () => {
    expect(deviceOf('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36')).toBeNull();
    expect(deviceOf('')).toBeNull();
  });
});
