import { FILES_SIZE, PickedFile, extensionOf, fitWithin, isPicture, pickFile, pictureAddress, toUploads } from './ticket-files';

const file = (name: string, content: BlobPart = 'some text', type = 'text/plain'): File => new File([content], name, { type });
const picked = (size = 1): PickedFile => ({ name: 'log.txt', content: new Blob([new Uint8Array(size)]) });

describe('pickFile', () => {
  it('takes the kinds that a shop can open, by their name', async () => {
    for (const name of ['log.txt', 'APP.LOG', 'invoice.pdf', 'screen.PNG', 'photo.jpeg'])
      expect(await pickFile(file(name), []), name).toEqual({ name, content: expect.any(Blob) });
    for (const name of ['setup.exe', 'page.html', 'drawing.svg', 'notes', 'photo.png.zip'])
      expect(await pickFile(file(name), []), name).toEqual({ text: 'support.file_kind', file: name });
  });

  it('holds how many go, and how large they are together', async () => {
    expect(
      await pickFile(
        file('log.txt'),
        Array.from({ length: 5 }, () => picked()),
      ),
    ).toEqual({ text: 'support.files_many', file: 'log.txt' });
    expect(await pickFile(file('log.txt'), [picked(FILES_SIZE)])).toEqual({ text: 'support.files_large', file: 'log.txt' });
    expect(await pickFile(file('log.txt', '1'), [picked(FILES_SIZE - 1)])).toMatchObject({ name: 'log.txt' });
  });

  it('has nothing to send of an empty file', async () => {
    expect(await pickFile(file('log.txt', ''), [])).toEqual({ text: 'support.file_unread', file: 'log.txt' });
  });

  it('draws a photo again whatever its size, and another picture only when it is large', async () => {
    const drawn = new Blob(['drawn']);
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000, close }));
    const context = { fillRect: vi.fn(), drawImage: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(drawn));
    try {
      // a small photo comes out larger, and goes all the same: the place it was taken at is not in it any more
      expect(await pickFile(file('here.JPEG', 'xy', 'image/jpeg'), [])).toEqual({ name: 'here.jpg', content: drawn });
      expect(context.drawImage).toHaveBeenLastCalledWith(expect.anything(), 0, 0, 2400, 1800);

      const screen = file('screen.png', 'xy', 'image/png');
      expect(await pickFile(screen, [])).toEqual({ name: 'screen.png', content: screen });
      const large = file('screen.png', new Uint8Array(2_000_000), 'image/png');
      expect(await pickFile(large, [])).toEqual({ name: 'screen.jpg', content: drawn });
      expect(close).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it('sends a large picture that this browser can not draw as it is', async () => {
    const photo = file('photo.jpg', new Uint8Array(2_000_000), 'image/jpeg');
    expect(await pickFile(photo, [])).toEqual({ name: 'photo.jpg', content: photo });
  });
});

describe('the files of a message', () => {
  it('go by their name and their bytes in base64', async () => {
    expect(await toUploads([{ name: 'log.txt', content: new Blob(['Hello']) }])).toEqual([{ fileName: 'log.txt', content: 'SGVsbG8=' }]);
  });

  it('are shown by the page only when they are pictures', () => {
    expect(isPicture('image/png')).toBe(true);
    expect(isPicture('image/svg+xml')).toBe(false);
    expect(isPicture('text/html')).toBe(false);
  });

  it('are shown by an address of the kind that was told, whatever the answer called itself', async () => {
    const address = await pictureAddress(new Blob(['x'], { type: 'application/octet-stream' }), 'image/png');
    expect(address).toBe('data:image/png;base64,eA==');
  });
});

describe('fitWithin', () => {
  it('keeps the shape of a picture that is too large, and leaves another alone', () => {
    expect(fitWithin(4000, 3000, 2400)).toEqual({ width: 2400, height: 1800 });
    expect(fitWithin(1000, 8000, 2400)).toEqual({ width: 300, height: 2400 });
    expect(fitWithin(800, 600, 2400)).toEqual({ width: 800, height: 600 });
  });
});

describe('extensionOf', () => {
  it('is what stands after the last dot', () => {
    expect(extensionOf('a.b.PNG')).toBe('.png');
    expect(extensionOf('README')).toBe('');
  });
});
