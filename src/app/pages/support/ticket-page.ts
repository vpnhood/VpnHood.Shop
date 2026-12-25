import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TicketConversation, TicketFile, TicketMessageRequest } from '../../core/api/models';
import { readProblem } from '../../core/api/problem';
import { ShopApi } from '../../core/api/shop-api';
import { AuthService, SignInNeeded } from '../../core/auth/auth';
import { I18n, WordKey } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { ShopStore } from '../../core/shop/shop-store';
import { readDraft } from '../../core/support/drafts';
import { SupportStore } from '../../core/support/support-store';
import { isPicture, pictureAddress } from '../../core/support/ticket-files';
import { ticketLabel, ticketRefusal } from '../../core/support/ticket-texts';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';
import { Composer } from './composer';
import { SupportElsewhere } from './support-elsewhere';

/** One ticket: what the customer wrote and what the shop answered, in the order it was written, and the box to go on. */
@Component({
  selector: 'shop-ticket-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon, Status, Composer, SupportElsewhere],
  host: { class: 'view', '(document:visibilitychange)': 'onVisibilityChange()' },
  templateUrl: './ticket-page.html',
})
export class TicketPage {
  readonly ticketNumber = input.required<string>();

  private readonly api = inject(ShopApi);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly i18n = inject(I18n);
  protected readonly auth = inject(AuthService);
  protected readonly shop = inject(ShopStore);
  protected readonly support = inject(SupportStore);
  private readonly viewer = viewChild<ElementRef<HTMLDialogElement>>('viewer');

  protected readonly state = signal<'loading' | 'ready' | 'not-found' | 'failed' | 'sign-in'>('loading');
  private readonly conversation = signal<TicketConversation | null>(null);

  /** It was opened on the page that led here, which is told until its first answer comes. */
  protected readonly isSent = signal(inject(Router).currentNavigation()?.extras.state?.['isSent'] === true);
  protected readonly closing = signal(false);

  /** The customer adds something while the shop has still to answer. */
  protected readonly isWriting = signal(false);
  protected readonly problem = signal<WordKey | null>(null);

  /** The file that is on its way, by its id. */
  protected readonly opening = signal<string | null>(null);
  protected readonly picture = signal<{ readonly name: string; readonly address: string } | null>(null);

  protected readonly view = computed(() => {
    const conversation = this.conversation();
    if (!conversation) return null;
    const { ticket, messages } = conversation;
    return {
      ticket,
      label: ticketLabel({ state: ticket.state, hasNewAnswer: false }),
      isClosed: ticket.state === 'Closed',
      isWaiting: ticket.state !== 'Closed' && ticket.state !== 'Answered',
      isAnswered: messages.some((message) => message.isFromStaff),
      messages: messages.map((message) => ({
        id: message.messageId,
        isMine: !message.isFromStaff,
        text: message.text,
        author: message.isFromStaff ? message.authorName : this.i18n.t('support.you'),
        time: message.createdTime,
        date: this.i18n.dateTime(message.createdTime),
        files: message.files.map((file) => ({ file, size: this.i18n.fileSize(file.size) })),
      })),
    };
  });

  constructor() {
    effect(() => {
      const ticketNumber = this.ticketNumber();
      untracked(() => {
        const customer = this.auth.customer();
        this.conversation.set(null);
        // what they began to write is still there
        this.isWriting.set(customer !== null && readDraft(customer.customerId, ticketNumber) !== '');
        void this.load();
      });
    });
  }

  protected async load(): Promise<void> {
    const ticketNumber = this.ticketNumber();
    if (!this.conversation()) this.state.set('loading');
    try {
      const conversation = await this.api.ticket(ticketNumber);
      if (ticketNumber === this.ticketNumber()) this.show(conversation);
    } catch (error) {
      // what is on the page already stays: a look again that failed takes nothing away
      if (ticketNumber !== this.ticketNumber() || this.conversation()) return;
      const { code } = readProblem(error);
      if (error instanceof SignInNeeded) this.state.set('sign-in');
      else this.state.set(code === 'ticket-not-found' || code === 'ticket-none-here' ? 'not-found' : 'failed');
    }
  }

  protected readonly send = async (message: TicketMessageRequest, ticketNumber: string): Promise<void> => {
    const conversation = await this.api.writeOnTicket(ticketNumber, message, this.i18n.language().code);
    if (ticketNumber !== this.ticketNumber()) return;
    this.show(conversation);
    this.isSent.set(false);
    this.isWriting.set(false);
  };

  protected write(): void {
    this.isWriting.set(true);
    afterNextRender(() => this.document.getElementById('message-text')?.focus(), { injector: this.injector });
  }

  protected async close(): Promise<void> {
    const conversation = this.conversation();
    if (this.closing() || !conversation) return;
    const { ticketNumber, lastMessageTime } = conversation.ticket;
    this.closing.set(true);
    this.problem.set(null);
    try {
      const closed = await this.api.closeTicket(ticketNumber, conversation.messages.at(-1)?.createdTime ?? lastMessageTime);
      if (ticketNumber === this.ticketNumber()) this.show(closed);
      this.isSent.set(false);
    } catch (error) {
      // an answer came that they have not read: it is shown first
      if (readProblem(error).code === 'ticket-changed') await this.load();
      if (!(error instanceof SignInNeeded)) this.problem.set(ticketRefusal(error));
    }
    this.closing.set(false);
  }

  /** Shows a picture here, and saves any other file. */
  protected async open(file: TicketFile): Promise<void> {
    if (this.opening()) return;
    this.opening.set(file.fileId);
    this.problem.set(null);
    try {
      const content = await this.api.ticketFile(this.ticketNumber(), file.fileId);
      if (isPicture(file.contentType)) {
        this.picture.set({ name: file.fileName, address: await pictureAddress(content, file.contentType) });
        this.viewer()?.nativeElement.showModal();
      } else this.save(content, file.fileName);
    } catch (error) {
      if (!(error instanceof SignInNeeded)) this.problem.set('support.file_failed');
    }
    this.opening.set(null);
  }

  protected signIn(): void {
    void this.auth.signIn().catch(() => undefined);
  }

  /** A customer who comes back to the tab sees an answer that came meanwhile. */
  protected onVisibilityChange(): void {
    if (this.document.visibilityState === 'visible' && this.conversation()) void this.load();
  }

  private show(conversation: TicketConversation): void {
    this.conversation.set(conversation);
    this.state.set('ready');
    const last = conversation.messages.at(-1);
    if (conversation.ticket.hasNewAnswer && last) void this.markRead(conversation.ticket.ticketNumber, last.createdTime);
  }

  private async markRead(ticketNumber: string, seenMessageTime: string): Promise<void> {
    try {
      await this.api.readTicket(ticketNumber, seenMessageTime);
      await this.support.refresh();
    } catch {
      // it stays marked as new, and is read once more at the next look
    }
  }

  private save(content: Blob, name: string): void {
    const address = URL.createObjectURL(content);
    const link = this.document.createElement('a');
    link.href = address;
    link.download = name;
    link.click();
    // the browser has taken it by then
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
  }
}
