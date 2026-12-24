/** What the app is for, each with a card of its own on the download page. */
export type Device = 'android' | 'apple' | 'windows' | 'linux' | 'router';

/** What the browser tells of itself (`navigator`). */
export interface BrowserFacts {
  readonly userAgent: string;
  readonly maxTouchPoints: number;
}

/** The device the page is open on; null where no download is for it, or the browser does not tell. */
export function visitorDevice({ userAgent, maxTouchPoints }: BrowserFacts): Device | null {
  // first, as an Android browser names Linux too
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'apple';
  // an iPad's browser says that it is a Mac, but no Mac has a touch screen
  if (/Macintosh/.test(userAgent)) return maxTouchPoints > 1 ? 'apple' : null;
  if (/Windows NT/.test(userAgent)) return 'windows';
  // a Chromebook runs no Linux app by itself
  return /Linux/.test(userAgent) && !/CrOS/.test(userAgent) ? 'linux' : null;
}
