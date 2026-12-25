import { PreviewChange, PreviewLink, readPreviewShop } from './preview-link';

const EDITOR = 'https://console.example.com';
const OTHER = 'https://other.example.com';

/** A window as the link uses one: its parent, its messages and its timers. */
function fakeView() {
  const listeners: ((event: MessageEvent) => void)[] = [];
  const sent: { message: unknown; origin: string }[] = [];
  const parent = { postMessage: (message: unknown, origin: string) => sent.push({ message, origin }) };
  const view = {
    parent,
    addEventListener: (_: string, listener: (event: MessageEvent) => void) => listeners.push(listener),
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
  } as unknown as Window;
  /** A message as a browser hands it over: from a window, at an origin. */
  const receive = (data: unknown, origin = EDITOR, source: unknown = parent): void =>
    listeners.forEach((listener) => listener({ data, origin, source } as MessageEvent));
  return { view, sent, receive };
}

const message = (type: string, more: object = {}) => ({ channel: 'shop-preview', type, ...more });

describe('PreviewLink', () => {
  afterEach(() => vi.useRealTimers());

  it('says that the page is there, with nothing in it, and waits for what to show', async () => {
    const { view, sent, receive } = fakeView();
    const opening = new PreviewLink(view, [EDITOR]).open();
    expect(sent).toEqual([{ message: { channel: 'shop-preview', type: 'ready', format: 1 }, origin: '*' }]);

    receive(message('open', { shop: { name: 'Falcon VPN' }, sample: 'three', design: { settings: {} }, language: 'fa', look: 'dark' }));
    expect(await opening).toEqual({
      shop: { name: 'Falcon VPN' },
      sample: 'three',
      design: { settings: {} },
      language: 'fa',
      look: 'dark',
    });
  });

  it('listens to the page that frames it alone: its window, at an origin that the configuration names', async () => {
    const { view, receive } = fakeView();
    const opening = new PreviewLink(view, [EDITOR]).open();
    receive(message('open', { shop: 'a stranger' }), OTHER);
    receive(message('open', { shop: 'another window' }), EDITOR, {});
    receive({ type: 'open', shop: 'another channel' });
    receive('open');
    receive(message('open', { shop: 'the page that frames it' }));
    expect((await opening)?.shop).toBe('the page that frames it');
  });

  it('keeps to the one page that opened it, also against another that the configuration names', async () => {
    const { view, receive } = fakeView();
    const link = new PreviewLink(view, [EDITOR, OTHER]);
    const changes: PreviewChange[] = [];
    link.onChange((change) => changes.push(change));
    const opening = link.open();
    receive(message('open', { shop: 1 }));
    await opening;

    receive(message('design', { design: 'theirs' }), OTHER);
    receive(message('design', { design: 'ours' }));
    expect(changes).toEqual([{ type: 'design', design: 'ours' }]);
  });

  it('hands on what the page changes, and no page that it does not have', async () => {
    const { view, receive } = fakeView();
    const link = new PreviewLink(view, [EDITOR]);
    const changes: PreviewChange[] = [];
    link.onChange((change) => changes.push(change));
    const opening = link.open();
    receive(message('open', {}));
    await opening;

    receive(message('shop', { shop: { name: 'Eagle' }, sample: 'one' }));
    receive(message('language', { language: 'de' }));
    receive(message('language', { language: 7 }));
    receive(message('page', { page: 'checkout' }));
    receive(message('page', { page: '//example.com' }));
    receive(message('page', { page: 'orders' }));
    receive(message('look', { look: 'dark' }));
    receive(message('look', { look: 'sepia' }));
    receive(message('unknown'));
    expect(changes).toEqual([
      { type: 'shop', shop: { name: 'Eagle' }, sample: 'one' },
      { type: 'language', language: 'de' },
      { type: 'page', page: 'checkout' },
      { type: 'look', look: 'dark' },
      { type: 'look', look: null },
    ]);
  });

  it('takes an open that comes again as everything changed', async () => {
    const { view, receive } = fakeView();
    const link = new PreviewLink(view, [EDITOR]);
    const changes: PreviewChange[] = [];
    link.onChange((change) => changes.push(change));
    const opening = link.open();
    receive(message('open', {}));
    await opening;

    receive(message('open', { shop: 2, design: 3, language: 'tr' }));
    expect(changes).toEqual([
      { type: 'shop', shop: 2, sample: null },
      { type: 'design', design: 3 },
      { type: 'look', look: null },
      { type: 'language', language: 'tr' },
    ]);
  });

  it('keeps what comes while the app is starting for whoever listens first, and says which page shows', async () => {
    const { view, sent, receive } = fakeView();
    const link = new PreviewLink(view, [EDITOR]);
    const opening = link.open();
    receive(message('open', {}));
    await opening;

    receive(message('design', { design: 'early' }));
    receive(message('page', { page: 'download' }));
    const changes: PreviewChange[] = [];
    link.onChange((change) => changes.push(change));
    expect(changes).toEqual([
      { type: 'design', design: 'early' },
      { type: 'page', page: 'download' },
    ]);

    link.tellShown('/download');
    expect(sent.at(-1)).toEqual({ message: { channel: 'shop-preview', type: 'shown', path: '/download' }, origin: EDITOR });
  });

  it('has nothing to show where nobody frames the page, or nobody answers', async () => {
    const alone = fakeView();
    (alone.view as { parent: unknown }).parent = alone.view;
    expect(await new PreviewLink(alone.view, [EDITOR]).open()).toBeNull();

    vi.useFakeTimers();
    const framed = fakeView();
    const opening = new PreviewLink(framed.view, [EDITOR]).open();
    vi.advanceTimersByTime(10_000);
    expect(await opening).toBeNull();
  });
});

describe('readPreviewShop', () => {
  afterEach(() => vi.unstubAllGlobals());

  const shop = { name: 'Falcon VPN', color: '#594ae2', currencies: ['USD'], products: [{ name: 'Its own' }] };

  it('is the shop as it was handed over, where no sample is named, or none that the build has', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('nothing is asked for')));
    expect(await readPreviewShop(shop, null, 'https://preview.example.com/')).toBe(shop);
    expect(await readPreviewShop(shop, '../../shop.config', 'https://preview.example.com/')).toBe(shop);
  });

  it("is the shop with a sample's products and currencies, read from the build's own files", async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (address: URL) => {
      asked.push(address.href);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ currencies: ['EUR'], products: [{ name: 'A sample' }] }) });
    });
    expect(await readPreviewShop(shop, 'three', 'https://preview.example.com/')).toEqual({
      name: 'Falcon VPN',
      color: '#594ae2',
      currencies: ['EUR'],
      products: [{ name: 'A sample' }],
    });
    expect(asked).toEqual(['https://preview.example.com/design/samples/three.json']);
  });
});
