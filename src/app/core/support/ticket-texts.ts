import { Ticket, TicketState } from '../api/models';
import { readProblem } from '../api/problem';
import { WordKey } from '../i18n/i18n';

export interface TicketLabel {
  readonly text: WordKey;
  readonly tone: 'solid' | 'success' | 'warning' | 'brand' | 'neutral';
}

const STATES: Readonly<Record<TicketState, TicketLabel>> = {
  New: { text: 'ticket.waiting', tone: 'warning' },
  NewMessage: { text: 'ticket.waiting', tone: 'warning' },
  InProgress: { text: 'ticket.in_progress', tone: 'brand' },
  Answered: { text: 'ticket.answered', tone: 'success' },
  Closed: { text: 'ticket.closed', tone: 'neutral' },
};

/** Where a ticket stands for whoever asked; one of a state that a later API adds waits. */
export function ticketLabel(ticket: Pick<Ticket, 'hasNewAnswer' | 'state'>): TicketLabel {
  if (ticket.hasNewAnswer) return { text: 'ticket.new_answer', tone: 'solid' };
  return Object.hasOwn(STATES, ticket.state) ? STATES[ticket.state as TicketState] : STATES.New;
}

const REFUSALS: Readonly<Record<string, WordKey>> = {
  'ticket-off': 'support.refused_off',
  'ticket-none-here': 'support.refused_off',
  'ticket-not-found': 'support.not_found_title',
  'ticket-changed': 'support.refused_changed',
  'ticket-file-invalid': 'support.refused_file',
  'ticket-too-many-open': 'support.refused_open',
  'ticket-too-many-messages': 'support.refused_often',
  'ticket-too-many-files': 'support.refused_files',
  'ticket-full': 'support.refused_full',
  'ticket-unavailable': 'support.refused_away',
};

/** Why a message did not go, in the page's own words. */
export function ticketRefusal(error: unknown): WordKey {
  const problem = readProblem(error);
  if (problem.status === 0) return 'refusal.network';
  return (problem.code !== null && Object.hasOwn(REFUSALS, problem.code) ? REFUSALS[problem.code] : undefined) ?? 'support.refused_other';
}

const CODE = /(?:^|\P{Nd})\p{Nd}(?:[\s-]?\p{Nd}){19}(?!\p{Nd})/u;

/** Whether a text holds 20 digits in a row, as a premium code has, in groups or not: whoever reads it could use it. */
export function holdsCode(text: string): boolean {
  return CODE.test(text);
}
