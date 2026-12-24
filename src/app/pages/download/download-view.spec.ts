import english from '../../../dictionary/en.json';
import { AppDownload } from '../../core/api/models';
import { formatFileSize } from '../../core/format/format';
import { WordKey, WordParams } from '../../core/i18n/i18n';
import { devicesOf } from './download-view';
import { Device } from './visitor-device';

const page = {
  t: (key: WordKey, params: WordParams = {}) => english[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params[name])),
  fileSize: (bytes: number) => formatFileSize(bytes, 'en'),
  ltr: (text: string) => text,
};

const store = (kind: string, url: string): AppDownload => ({ kind, url, version: null, size: null, minOsVersion: '7.0' });
const file = (kind: string, name: string): AppDownload => ({
  kind,
  url: `https://files.example.com/6f1c/1.0.3/${name}`,
  version: '1.0.3',
  size: 71_303_168,
  minOsVersion: '10',
});

const cards = (downloads: AppDownload[], visitors: Device | null = null) =>
  devicesOf({ name: 'Falcon VPN', downloads }, visitors, page, 'https://shop.example.com/');

describe('the download page', () => {
  it('has a card for each device the app is there for, the visitor’s own first', () => {
    const downloads = [
      store('GooglePlay', 'https://play.google.com/store/apps/details?id=com.example.falcon'),
      store('AppStore', 'https://apps.apple.com/app/id1234567890'),
      file('WindowsFile', 'FalconVPN-win-x64.exe'),
      file('LinuxFile', 'FalconVPN-linux.run'),
    ];
    expect(cards(downloads).map((card) => card.device)).toEqual(['android', 'apple', 'windows', 'linux']);
    expect(cards(downloads, 'windows').map((card) => card.device)).toEqual(['windows', 'android', 'apple', 'linux']);
    expect(cards(downloads, 'windows').map((card) => card.isVisitors)).toEqual([true, false, false, false]);
    // nothing for it: no card, and none is said to be theirs
    expect(cards(downloads, 'router').some((card) => card.isVisitors)).toBe(false);
  });

  it('gives a file with its facts and its steps, beside the stores', () => {
    const [android] = cards([
      store('GalaxyStore', 'https://galaxystore.samsung.com/detail/com.example'),
      file('AndroidFile', 'FalconVPN.apk'),
    ]);
    expect(android?.stores).toEqual([
      { kind: 'GalaxyStore', name: 'Galaxy Store', address: 'https://galaxystore.samsung.com/detail/com.example' },
    ]);
    expect(android?.file?.address).toBe('https://files.example.com/6f1c/1.0.3/FalconVPN.apk');
    expect(android?.file?.steps.at(-1)).toBe('Choose Install, then open Falcon VPN.');
    expect(android?.facts).toBe('Android 7.0 or later · Version 1.0.3 · 71\u00a0MB');
  });

  it('gives a command where the app is installed by one', () => {
    const [linux, router] = cards([
      file('LinuxFile', 'FalconVPN-linux.run'),
      file('RouterX64File', 'FalconVPN-openwrt-x86_64.apk'),
      file('RouterArm64File', 'FalconVPN-openwrt-aarch64.apk'),
    ]);
    expect(linux?.commands).toEqual([
      {
        choice: null,
        command:
          "curl -fLo FalconVPN-linux.run 'https://files.example.com/6f1c/1.0.3/FalconVPN-linux.run' && sudo bash FalconVPN-linux.run",
      },
    ]);
    expect(router?.commands.map((command) => command.choice)).toEqual(['ARM64', 'Intel or AMD']);
    expect(router?.commands[1]?.command).toContain('apk add --allow-untrusted ./FalconVPN-openwrt-x86_64.apk');
  });

  it('lets no address out of its quotation marks in a command', () => {
    const [linux] = cards([{ ...file('LinuxFile', ''), url: "https://files.example.com/a'$(reboot)'/x;$(reboot).run" }]);
    expect(linux?.commands[0]?.command).toBe(
      "curl -fLo xreboot.run 'https://files.example.com/a%27$(reboot)%27/x;$(reboot).run' && sudo bash xreboot.run",
    );
  });

  it('names a television on the iPhone’s card, and alone where there is nothing else', () => {
    const television = store('AppleTv', 'https://apps.apple.com/app/id1234567890');
    const [both] = cards([store('AppStore', 'https://apps.apple.com/app/id1234567890'), television]);
    expect(both?.name).toBe('iPhone and iPad');
    expect(both?.stores).toHaveLength(1);
    expect(both?.note).toContain('On Apple TV');
    expect(cards([television])[0]?.name).toBe('Apple TV');
    expect(cards([television])[0]?.facts).toBe('tvOS 7.0 or later');
  });

  it('leaves out what it does not know, and an address that a page may not lead to', () => {
    expect(cards([store('HarmonyStore', 'https://example.com/')])).toEqual([]);
    expect(cards([store('GooglePlay', 'javascript:alert(1)')])).toEqual([]);
  });
});
