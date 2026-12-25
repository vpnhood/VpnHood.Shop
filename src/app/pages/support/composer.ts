import {
  ChangeDetectionStrategy,
  Component,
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
import { TicketMessageRequest } from '../../core/api/models';
import { SignInNeeded } from '../../core/auth/auth';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { keepDraft, readDraft } from '../../core/support/drafts';
import { FILES_SIZE, FILE_COUNT, FILE_EXTENSIONS, PickedFile, pickFile, toUploads } from '../../core/support/ticket-files';
import { holdsCode, ticketRefusal } from '../../core/support/ticket-texts';
import { newGuid } from '../../core/util/guid';
import { Icon } from '../../ui/icon';

const TEXT_LENGTH = 10_000;

/**
 * The box a message is written in, with its files. What is typed stays until it is sent: through a refusal, a look at another page,
 * and a sign-in that has to be made again.
 */
@Component({
  selector: 'shop-composer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Icon],
  host: { class: 'composer' },
  templateUrl: './composer.html',
})
export class Composer {
  /** Whose message it is, and what it is on: what an unsent one is kept by. */
  readonly customerId = input.required<string>();
  readonly about = input.required<string>();
  /** What goes with it from beside the box: with another one it is another message. */
  readonly detail = input('');
  /** The shop's name, which a warning says. */
  readonly shopName = input.required<string>();
  /** Sends the message, on what it was written on; a failure is told here, and the message stays. */
  readonly sender = input.required<(message: TicketMessageRequest, about: string) => Promise<void>>();

  protected readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
  private readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');

  protected readonly text = signal('');
  protected readonly files = signal<readonly PickedFile[]>([]);
  protected readonly reading = signal(false);
  protected readonly sending = signal(false);
  private readonly textFault = signal<'missing' | 'long' | null>(null);
  private readonly fileFault = signal<{ readonly text: Parameters<I18n['t']>[0]; readonly file: string } | null>(null);
  private readonly refusal = signal<Parameters<I18n['t']>[0] | null>(null);

  protected readonly accepted = FILE_EXTENSIONS.join(',');
  protected readonly holdsCode = computed(() => holdsCode(this.text()));
  protected readonly rows = computed(() =>
    this.files().map((file) => ({ file, name: file.name, size: this.i18n.fileSize(file.content.size) })),
  );

  private readonly limits = computed(() => ({ count: this.i18n.number(FILE_COUNT), size: this.i18n.fileSize(FILES_SIZE) }));
  protected readonly filesHelp = computed(() => this.i18n.t('support.files_help', this.limits()));

  protected readonly textProblem = computed(() => {
    const fault = this.textFault();
    if (fault === 'missing') return this.i18n.t('support.message_missing');
    return fault === 'long' ? this.i18n.t('support.message_long', { count: this.i18n.number(TEXT_LENGTH) }) : null;
  });
  protected readonly filesProblem = computed(() => {
    const fault = this.fileFault();
    return fault ? this.i18n.t(fault.text, { file: fault.file, ...this.limits() }) : null;
  });
  protected readonly problem = computed(() => {
    const refusal = this.refusal();
    return refusal ? this.i18n.t(refusal) : null;
  });

  /** The same for a message that is sent again after a lost answer, so it is kept once; another message has another. */
  private requestId: string | null = null;

  constructor() {
    effect(() => {
      const [customerId, about] = [this.customerId(), this.about()];
      untracked(() => {
        this.text.set(readDraft(customerId, about));
        this.files.set([]);
        this.forgetFaults();
      });
    });
    effect(() => {
      this.detail();
      this.requestId = null;
    });
  }

  protected onText(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement).value);
    this.forgetFaults();
    keepDraft(this.customerId(), this.about(), this.text());
  }

  protected async onPicked(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const picked = [...(field.files ?? [])];
    // the same file can be picked again
    field.value = '';
    if (picked.length === 0 || this.reading()) return;
    const about = this.about();
    this.forgetFaults();
    this.reading.set(true);
    for (const file of picked) {
      const ready = await pickFile(file, this.files());
      // for the ticket that was here when they were picked, and no other
      if (about !== this.about()) break;
      if ('text' in ready) {
        this.fileFault.set(ready);
        break;
      }
      this.files.update((files) => [...files, ready]);
    }
    this.reading.set(false);
  }

  protected remove(file: PickedFile): void {
    this.files.update((files) => files.filter((other) => other !== file));
    this.forgetFaults();
  }

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.sending() || this.reading()) return;
    this.refusal.set(null);
    const text = this.text().trim();
    this.textFault.set(text === '' ? 'missing' : text.length > TEXT_LENGTH ? 'long' : null);
    if (this.textFault()) {
      this.box().nativeElement.focus();
      return;
    }

    // as it is now: the page may go on to another ticket before the files are read, or the answer comes
    const [customerId, about, send] = [this.customerId(), this.about(), this.sender()];
    const requestId = (this.requestId ??= newGuid());
    this.sending.set(true);
    try {
      await send({ requestId, text, files: await toUploads(this.files()) }, about);
      keepDraft(customerId, about, '');
      if (about === this.about()) this.clear();
    } catch (error) {
      // led to the sign-in page, or back from it without one: the text is kept, and nothing is wrong with it
      if (about === this.about() && !(error instanceof SignInNeeded)) this.refusal.set(ticketRefusal(error));
    }
    this.sending.set(false);
  }

  private clear(): void {
    this.text.set('');
    this.files.set([]);
    this.forgetFaults();
    // the box takes its first height again once it is empty
    afterNextRender(() => this.box().nativeElement.scrollTo({ top: 0 }), { injector: this.injector });
  }

  // what is sent has changed, so what was wrong with it is not said any more, and it is another message than the one before
  private forgetFaults(): void {
    this.requestId = null;
    this.textFault.set(null);
    this.fileFault.set(null);
    this.refusal.set(null);
  }
}
