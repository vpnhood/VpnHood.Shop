/**
 * The tickets of the mock (mock-api.mjs): what its customers wrote to the shop, and what "the shop" answered. All of it is in memory.
 */
import { randomInt, randomUUID } from 'node:crypto';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const EXTENSIONS = /\.(jpe?g|png|gif|webp|pdf|txt|log)$/i;
const MAX_TEXT = 10_000;
const MAX_FILES = 5;
const MAX_FILES_SIZE = 10 * 1024 * 1024;

/** A premium code, in groups or not: the API leaves it out of a subject that it makes of the first words. */
const CODE = /(?<!\d)\d(?:[\s-]?\d){19}(?!\d)/g;

/** The longest request with files that the mock reads: they come in base64. */
export const TICKET_BODY_SIZE = 15_000_000;

export function createTickets() {
  let tickets = []; // the last written on first
  let requests = new Map(); // requestId → its ticket
  let clock = 0;

  /** A time that is later than every one before it, so messages of one moment keep their order. */
  const now = () => new Date((clock = Math.max(Date.now(), clock + 1))).toISOString();

  const number = () => `${Array.from({ length: 3 }, () => LETTERS[randomInt(LETTERS.length)]).join('')}-${randomInt(100_000, 1_000_000)}`;

  const shown = ({ ticketNumber, subject, state, createdTime, lastMessageTime, hasNewAnswer, aboutId }) => ({
    ticketNumber,
    subject,
    state,
    createdTime,
    lastMessageTime,
    hasNewAnswer,
    aboutId,
  });

  const conversation = (ticket) => ({
    ticket: shown(ticket),
    messages: ticket.messages.map((message) => ({
      ...message,
      files: message.files.map(({ content: _content, ...file }) => file),
    })),
  });

  /** What a file is, by its first bytes. */
  function contentTypeOf(name, content) {
    if (content.subarray(0, 4).toString('latin1') === '\x89PNG') return 'image/png';
    if (content[0] === 0xff && content[1] === 0xd8) return 'image/jpeg';
    if (content.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
    return /\.(txt|log)$/i.test(name) ? 'text/plain' : null;
  }

  /** The files of a request as they are kept; null where one of them can't be taken. */
  function readFiles(files) {
    if (files === undefined) return [];
    if (!Array.isArray(files) || files.length > MAX_FILES) return null;
    const kept = files.map((file) => {
      const content = Buffer.from(String(file?.content ?? ''), 'base64');
      const fileName = String(file?.fileName ?? '');
      const contentType = EXTENSIONS.test(fileName) && content.length > 0 ? contentTypeOf(fileName, content) : null;
      return contentType && { fileId: randomUUID(), fileName, contentType, size: content.length, isDeleted: false, content };
    });
    return kept.includes(null) || kept.reduce((sum, file) => sum + file.size, 0) > MAX_FILES_SIZE ? null : kept;
  }

  function write(ticket, message) {
    const createdTime = now();
    ticket.messages.push({ messageId: randomUUID(), files: [], ...message, createdTime });
    ticket.lastMessageTime = createdTime;
    // answered or written on last: first in the list
    tickets = [ticket, ...tickets.filter((other) => other !== ticket)];
  }

  return {
    reset() {
      tickets = [];
      requests = new Map();
    },

    /** The shop answers every ticket that waits. */
    answer(text, shopName) {
      for (const ticket of [...tickets]) {
        if (ticket.state === 'Answered' || ticket.state === 'Closed') continue;
        write(ticket, { isFromStaff: true, authorName: shopName, text });
        Object.assign(ticket, { state: 'Answered', hasNewAnswer: true });
      }
    },

    close() {
      for (const ticket of tickets) ticket.state = 'Closed';
    },

    /**
     * One address of the customer's: `path` is what follows "tickets". Answers `{ status, body }`, `{ status, code }` for a refusal, or
     * `{ status, file }`; undefined for an address that is not there.
     */
    async handle({ method, path, query, readJson, customer, isMyOrder, mode }) {
      if (mode === 'away') return { status: 503, code: 'ticket-unavailable' };
      const mine = tickets.filter((ticket) => ticket.customerId === customer.customerId);
      const [ticketNumber, step, fileId] = path;

      if (method === 'GET' && path.length === 0) {
        const count = Math.min(Math.max(Number.parseInt(query.get('count') ?? '25', 10) || 25, 1), 50);
        const start = Number.parseInt(query.get('pageToken') ?? '0', 10) || 0;
        const nextPageToken = start + count < mine.length ? String(start + count) : null;
        return { status: 200, body: { tickets: mine.slice(start, start + count).map(shown), nextPageToken } };
      }
      if (method === 'GET' && ticketNumber === 'summary') {
        return { status: 200, body: { newAnswers: mine.filter((ticket) => ticket.hasNewAnswer).length } };
      }

      const ticket = mine.find((one) => one.ticketNumber === ticketNumber);
      if (path.length > 0 && !ticket) return { status: 404, code: 'ticket-not-found' };
      if (method === 'GET' && path.length === 1) return { status: 200, body: conversation(ticket) };
      if (method === 'GET' && step === 'files' && path.length === 3) {
        const file = ticket.messages.flatMap((message) => message.files).find((one) => one.fileId === fileId);
        return file ? { status: 200, file: file.content } : { status: 404, code: 'ticket-not-found' };
      }
      if (method !== 'POST') return undefined;

      const body = await readJson();
      if (step === 'close') {
        if (ticket.state !== 'Closed' && body?.seenMessageTime < ticket.lastMessageTime) return { status: 409, code: 'ticket-changed' };
        ticket.state = 'Closed';
        return { status: 200, body: conversation(ticket) };
      }
      if (step === 'read') {
        // an answer that came after what the page showed stays new
        if (body?.seenMessageTime >= ticket.lastMessageTime) ticket.hasNewAnswer = false;
        return { status: 204 };
      }
      if (path.length > 0 && step !== 'messages') return undefined;

      // a new ticket, or a message on one
      const before = requests.get(body?.requestId);
      if (before) return { status: 200, body: conversation(before) };
      if ((!ticket || ticket.state === 'Closed') && mode === 'off') return { status: 409, code: 'ticket-off' };
      if (!ticket && mode === 'too-many') return { status: 409, code: 'ticket-too-many-open' };
      const text = String(body?.text ?? '').trim();
      if (text === '' || text.length > MAX_TEXT) return { status: 400, code: 'ticket-invalid' };
      const files = readFiles(body.files);
      if (!files) return { status: 400, code: 'ticket-file-invalid' };
      if (body.aboutId && !isMyOrder(body.aboutId)) return { status: 404, code: 'order-not-found' };

      const createdTime = now();
      const written = ticket ?? {
        ticketNumber: number(),
        customerId: customer.customerId,
        subject: body.subject ?? text.split('\n')[0].replace(CODE, '…').slice(0, 80),
        state: 'New',
        createdTime,
        lastMessageTime: createdTime,
        hasNewAnswer: false,
        aboutId: body.aboutId ?? null,
        messages: [],
      };
      if (ticket) ticket.state = 'NewMessage';
      write(written, { isFromStaff: false, authorName: customer.email, text, files });
      requests.set(body.requestId, written);
      return { status: 200, body: conversation(written) };
    },
  };
}
