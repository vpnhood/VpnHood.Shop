import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Device } from '../pages/download/visitor-device';

/**
 * The signs of the devices that the app is for, on a 24 grid in the text's colour: each for the eye only, beside its name.
 * Android's, Windows', the terminal and the router are drawn here; Apple's is from Simple Icons (CC0).
 */
@Component({
  selector: 'shop-device-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'icon device-icon', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
      @switch (device()) {
        @case ('android') {
          <path
            d="M2.5 17.5a9.5 9.5 0 0 1 19 0zM8 13.6a1.05 1.05 0 1 0 0-2.1 1.05 1.05 0 0 0 0 2.1zm8 0a1.05 1.05 0 1 0 0-2.1 1.05 1.05 0 0 0 0 2.1z"
          />
          <path d="M6 5.5l2 3.6M18 5.5l-2 3.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        }
        @case ('apple') {
          <path
            d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04c-2.04.027-3.91 1.183-4.961 3.014c-2.117 3.675-.546 9.103 1.519 12.09c1.013 1.454 2.208 3.09 3.792 3.039c1.52-.065 2.09-.987 3.935-.987c1.831 0 2.35.987 3.96.948c1.637-.026 2.676-1.48 3.676-2.948c1.156-1.688 1.636-3.325 1.662-3.415c-.039-.013-3.182-1.221-3.22-4.857c-.026-3.04 2.48-4.494 2.597-4.559c-1.429-2.09-3.623-2.324-4.39-2.376c-2-.156-3.675 1.088-4.61 1.088M15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83c-1.207.052-2.662.805-3.532 1.818c-.78.896-1.454 2.338-1.273 3.714c1.338.104 2.715-.688 3.559-1.701"
          />
        }
        @case ('windows') {
          <path d="M3 3h8.5v8.5H3zM12.5 3H21v8.5h-8.5zM3 12.5h8.5V21H3zM12.5 12.5H21V21h-8.5z" />
        }
        @case ('linux') {
          <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
            <path d="M6.5 9l3 3-3 3M12.5 15.5h4.5" />
          </g>
        }
        @case ('router') {
          <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2.5" y="13" width="19" height="7" rx="2" />
            <path d="M6.5 16.5h.01M10 16.5h.01M17 13V9M13.9 6.1a4.4 4.4 0 0 1 6.2 0M15.4 8a2.3 2.3 0 0 1 3.2 0" />
          </g>
        }
      }
    </svg>
  `,
})
export class DeviceIcon {
  readonly device = input.required<Device>();
}
