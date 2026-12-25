import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'arrow'
  | 'attach'
  | 'check'
  | 'chevron'
  | 'clock'
  | 'code'
  | 'copy'
  | 'cross'
  | 'download'
  | 'file'
  | 'forward'
  | 'info'
  | 'offline'
  | 'question'
  | 'receipt'
  | 'sign-out'
  | 'support'
  | 'tag'
  | 'translate'
  | 'warning';

/**
 * The shop's icons: line drawings on a 24 grid, in the text's colour and at the text's size. They are part of the
 * page, so nothing is downloaded for them. Each is for the eye only: the words beside it say the same.
 */
@Component({
  selector: 'shop-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'icon',
    '[class.icon--directional]': "name() === 'arrow' || name() === 'forward' || name() === 'sign-out'",
    'aria-hidden': 'true',
  },
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      focusable="false"
    >
      @switch (name()) {
        @case ('arrow') {
          <path d="M5 12h14M13 6l6 6-6 6" />
        }
        @case ('attach') {
          <path d="M19.5 11.5l-7.6 7.6a4.6 4.6 0 0 1-6.5-6.5l8-8a3 3 0 0 1 4.3 4.3l-8 8a1.5 1.5 0 0 1-2.1-2.1l7.1-7.1" />
        }
        @case ('check') {
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        }
        @case ('chevron') {
          <path d="M6 9l6 6 6-6" />
        }
        @case ('clock') {
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7.5V12l3 2" />
        }
        @case ('code') {
          <rect x="3" y="7" width="18" height="10" rx="2.5" />
          <path d="M7.5 12h.01M12 12h.01M16.5 12h.01" />
        }
        @case ('copy') {
          <rect x="9" y="9" width="11" height="11" rx="2.5" />
          <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
        }
        @case ('cross') {
          <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
        }
        @case ('download') {
          <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
        }
        @case ('file') {
          <path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5zM13.5 3v5.5H19" />
        }
        @case ('forward') {
          <path d="M9 6l6 6-6 6" />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5.5M12 7.5v.01" />
        }
        @case ('offline') {
          <path d="M5.5 9.5a10 10 0 0 1 13 0M8.5 13a6 6 0 0 1 7 0M12 17v.01M4 4l16 16" />
        }
        @case ('question') {
          <circle cx="12" cy="12" r="9" />
          <path d="M9.6 9.4a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 1.9M12 16.6v.01" />
        }
        @case ('receipt') {
          <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
          <path d="M9 8h6M9 12h6" />
        }
        @case ('sign-out') {
          <path d="M10 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M15 8l4 4-4 4M19 12H10" />
        }
        @case ('support') {
          <path d="M20 14.5a2.5 2.5 0 0 1-2.5 2.5H9l-5 4V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5z" />
          <path d="M8.5 9h7M8.5 12.5h4.5" />
        }
        @case ('tag') {
          <path
            d="M4 5.5A1.5 1.5 0 0 1 5.5 4h5.4a2 2 0 0 1 1.4.6l7.1 7.1a2 2 0 0 1 0 2.8l-4.9 4.9a2 2 0 0 1-2.8 0L4.6 12.3A2 2 0 0 1 4 10.9z"
          />
          <path d="M8.5 8.5h.01" />
        }
        @case ('translate') {
          <path d="M2.5 5.5h11M8 3v2.5M11.2 5.5c-1 3.6-3.6 6.6-7.7 8.5M4.8 8.5c1.2 2.2 3 4 5.4 5.3M12.5 21l4.5-11 4.5 11M14 17.5h6" />
        }
        @case ('warning') {
          <path d="M12 4.5l8.5 14.5h-17z" />
          <path d="M12 10.5v3.5M12 16.6v.01" />
        }
      }
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
}
