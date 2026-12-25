import { HttpErrorResponse } from '@angular/common/http';
import { holdsCode, ticketLabel, ticketRefusal } from './ticket-texts';

describe('ticketLabel', () => {
  it('says that a new message waits, whatever the shop calls it', () => {
    expect(ticketLabel({ state: 'New', hasNewAnswer: false }).text).toBe('ticket.waiting');
    expect(ticketLabel({ state: 'NewMessage', hasNewAnswer: false }).text).toBe('ticket.waiting');
    expect(ticketLabel({ state: 'Answered', hasNewAnswer: false }).text).toBe('ticket.answered');
  });

  it('puts an answer that was not read first', () => {
    expect(ticketLabel({ state: 'Answered', hasNewAnswer: true }).text).toBe('ticket.new_answer');
    expect(ticketLabel({ state: 'Closed', hasNewAnswer: true }).text).toBe('ticket.new_answer');
  });

  it('takes a state it does not know as one that waits', () => {
    expect(ticketLabel({ state: 'OnHold', hasNewAnswer: false }).text).toBe('ticket.waiting');
    expect(ticketLabel({ state: 'toString', hasNewAnswer: false }).text).toBe('ticket.waiting');
  });
});

describe('ticketRefusal', () => {
  const refusal = (status: number, code?: string) => new HttpErrorResponse({ status, error: code ? { status, code } : null });

  it('has words for each refusal', () => {
    expect(ticketRefusal(refusal(409, 'ticket-too-many-open'))).toBe('support.refused_open');
    expect(ticketRefusal(refusal(400, 'ticket-file-invalid'))).toBe('support.refused_file');
    expect(ticketRefusal(refusal(503, 'ticket-unavailable'))).toBe('support.refused_away');
  });

  it('tells no answer at all from a refusal that it does not know', () => {
    expect(ticketRefusal(refusal(0))).toBe('refusal.network');
    expect(ticketRefusal(refusal(409, 'something-new'))).toBe('support.refused_other');
    expect(ticketRefusal(refusal(500))).toBe('support.refused_other');
  });
});

describe('holdsCode', () => {
  it('finds a premium code, in groups or not, in any digits', () => {
    expect(holdsCode('My code 12345678901234567890 stopped')).toBe(true);
    expect(holdsCode('1234 5678 9012 3456 7890')).toBe(true);
    expect(holdsCode('code:1234-5678-9012-3456-7890.')).toBe(true);
    expect(holdsCode('۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶۷۸۹۰')).toBe(true);
  });

  it('leaves a phone number, a card, an order and a longer number alone', () => {
    expect(holdsCode('Call +49 1512 3456789')).toBe(false);
    expect(holdsCode('4242 4242 4242 4242')).toBe(false);
    expect(holdsCode('0190f5a2-7c1e-7a3b-9d4e-2f6b8c1a5e70')).toBe(false);
    expect(holdsCode('123456789012345678901')).toBe(false);
    expect(holdsCode('')).toBe(false);
  });
});
