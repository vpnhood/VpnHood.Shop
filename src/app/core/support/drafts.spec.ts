import { keepDraft, readDraft } from './drafts';

describe('a message that is not sent yet', () => {
  beforeEach(() => sessionStorage.clear());

  it('is there again for its writer, each where it was typed', () => {
    keepDraft('sara', 'new', 'My code stopped');
    keepDraft('sara', 'KQX-482913', 'It works again');
    expect(readDraft('sara', 'new')).toBe('My code stopped');
    expect(readDraft('sara', 'KQX-482913')).toBe('It works again');
  });

  it('is nobody else’s', () => {
    keepDraft('sara', 'new', 'My code stopped');
    expect(readDraft('omid', 'new')).toBe('');
  });

  it('is gone once it is sent', () => {
    keepDraft('sara', 'new', 'My code stopped');
    keepDraft('sara', 'new', '');
    expect(readDraft('sara', 'new')).toBe('');
    expect(sessionStorage.length).toBe(0);
  });
});
