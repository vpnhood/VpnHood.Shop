import { AppDownload, DownloadKind, ShopApp } from '../../core/api/models';
import { I18n, WordKey } from '../../core/i18n/i18n';
import { safeUrl } from '../../core/security/safe-url';
import { Device } from './visitor-device';

/** The page's texts and formats. */
type Formats = Pick<I18n, 't' | 'fileSize' | 'ltr'>;

/** The app's page in a store. */
export interface StoreView {
  readonly kind: DownloadKind;
  /** The store's own name, the same in every language. */
  readonly name: string;
  readonly address: string;
}

/** A file that is downloaded, and what to do with it. */
export interface FileView {
  readonly address: string;
  readonly steps: readonly string[];
}

/** A command that gets the app and installs it; `choice` tells it from the others of its card. */
export interface CommandView {
  readonly choice: string | null;
  readonly command: string;
}

/** A device's card. */
export interface DeviceView {
  readonly device: Device;
  readonly name: string;
  readonly about: string | null;
  readonly isVisitors: boolean;
  readonly stores: readonly StoreView[];
  readonly file: FileView | null;
  readonly commands: readonly CommandView[];
  /** What it needs, its version and its size, as one line. */
  readonly facts: string;
  /** That a television has it too. */
  readonly note: string | null;
}

const STORES: Partial<Record<DownloadKind, string>> = {
  GooglePlay: 'Google Play',
  GalaxyStore: 'Galaxy Store',
  AppStore: 'App Store',
  MicrosoftStore: 'Microsoft Store',
};

interface DeviceFacts {
  readonly name: WordKey;
  readonly about?: WordKey;
  readonly needs: WordKey;
  readonly kinds: readonly DownloadKind[];
}

const DEVICES: Record<Device, DeviceFacts> = {
  android: {
    name: 'download.android',
    about: 'download.android_about',
    needs: 'download.needs_android',
    kinds: ['GooglePlay', 'GalaxyStore', 'AndroidFile'],
  },
  apple: { name: 'download.apple', needs: 'download.needs_apple', kinds: ['AppStore', 'AppleTv'] },
  windows: { name: 'download.windows', needs: 'download.needs_windows', kinds: ['MicrosoftStore', 'WindowsFile'] },
  linux: { name: 'download.linux', needs: 'download.needs_linux', kinds: ['LinuxFile'] },
  router: {
    name: 'download.router',
    about: 'download.router_about',
    needs: 'download.needs_router',
    kinds: ['RouterArm64File', 'RouterX64File'],
  },
};

const DEVICE_ORDER: readonly Device[] = ['android', 'apple', 'windows', 'linux', 'router'];

/** The cards of the download page: a device each, the visitor's own first. */
export function devicesOf(app: ShopApp, visitors: Device | null, i18n: Formats, base: string): readonly DeviceView[] {
  // an address that a page may not lead to is as good as none
  const downloads = app.downloads.flatMap((download) => {
    const address = safeUrl(download.url, base);
    return address ? [{ ...download, url: address }] : [];
  });

  return DEVICE_ORDER.map((device) => viewOf(device, app.name, downloads, visitors, i18n))
    .filter((view): view is DeviceView => view !== null)
    .sort((one, other) => Number(other.isVisitors) - Number(one.isVisitors));
}

function viewOf(
  device: Device,
  appName: string,
  downloads: readonly AppDownload[],
  visitors: Device | null,
  i18n: Formats,
): DeviceView | null {
  const { name, about, needs, kinds } = DEVICES[device];
  const own = kinds.flatMap((kind) => downloads.filter((download) => download.kind === kind));
  const first = own[0];
  if (!first) return null;

  const files = own.filter((download) => download.kind.endsWith('File'));
  const file = files[0];
  const app = i18n.ltr(appName);
  const television = own.some((download) => download.kind === 'AppleTv');
  const onlyTelevision = television && own.length === 1;
  return {
    device,
    name: i18n.t(onlyTelevision ? 'download.apple_tv' : name),
    about: about ? i18n.t(about) : null,
    isVisitors: device === visitors,
    stores: own.flatMap((download) => {
      const store = STORES[download.kind as DownloadKind];
      return store ? [{ kind: download.kind as DownloadKind, name: store, address: download.url }] : [];
    }),
    file: file && (device === 'android' || device === 'windows') ? { address: file.url, steps: stepsOf(device, app, i18n) } : null,
    commands: device === 'linux' || device === 'router' ? files.map((download) => commandOf(download, i18n)) : [],
    facts: [
      factOfSystem(onlyTelevision ? 'download.needs_apple_tv' : needs, first.minOsVersion, i18n),
      file?.version ? i18n.t('download.version', { version: file.version }) : null,
      file?.size ? i18n.fileSize(file.size) : null,
    ]
      .filter((fact): fact is string => fact !== null)
      .join(' · '),
    note: television ? i18n.t('download.apple_tv_note', { app }) : null,
  };
}

function factOfSystem(key: WordKey, version: string | null, i18n: Formats): string | null {
  // Linux has no one version to name: its text says which kind it has to be
  if (key === 'download.needs_linux') return i18n.t(key);
  // no piece of its own: "iOS 18.0" reads left to right as a whole, in a page that reads right to left too
  return version ? i18n.t(key, { version }) : null;
}

function stepsOf(device: 'android' | 'windows', app: string, i18n: Formats): readonly string[] {
  return device === 'android'
    ? [i18n.t('download.file_step_open'), i18n.t('download.android_step_allow'), i18n.t('download.file_step_install', { app })]
    : [i18n.t('download.file_step_open'), i18n.t('download.windows_step_run'), i18n.t('download.file_step_install', { app })];
}

function commandOf(download: AppDownload, i18n: Formats): CommandView {
  // it stands between quotation marks in the command, which an address may have in it
  const address = `'${download.url.replaceAll("'", '%27')}'`;
  const file = fileNameOf(download.url);
  if (download.kind === 'LinuxFile') return { choice: null, command: `curl -fLo ${file} ${address} && sudo bash ${file}` };

  return {
    choice: i18n.t(download.kind === 'RouterArm64File' ? 'download.router_arm64' : 'download.router_x64'),
    command: `cd /tmp && wget -O ${file} ${address} && apk update && apk add --allow-untrusted ./${file}`,
  };
}

/** What a command calls the file: the address's own name for it, as far as a command takes it as it is. */
function fileNameOf(address: string): string {
  const name = (new URL(address).pathname.split('/').pop() ?? '').replace(/[^A-Za-z0-9._-]+/g, '');
  return /^[A-Za-z0-9]/.test(name) ? name : 'app';
}
