import { TicketUpload } from '../api/models';
import { WordKey } from '../i18n/i18n';

/** What a message may carry, as the API holds it. */
export const FILE_COUNT = 5;
export const FILES_SIZE = 10 * 1024 * 1024;
export const FILE_EXTENSIONS: readonly string[] = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.txt', '.log'];

/** The kinds of picture that the page shows by itself; any other file is saved. */
const SHOWN_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/**
 * A large picture is made smaller before it goes: what it shows still reads. A photo is drawn again whatever its size, as a phone writes
 * the place it was taken at into it.
 */
const PHOTO_TYPE = 'image/jpeg';
const SMALLER_TYPES: readonly string[] = [PHOTO_TYPE, 'image/png', 'image/webp'];
const SMALLER_FROM = 1_500_000;
const LONGEST_SIDE = 2400;
const QUALITY = 0.88;

/** A file that the customer picked, ready to go. */
export interface PickedFile {
  readonly name: string;
  readonly content: Blob;
}

/** Why a file can't go, in words. */
export interface FileRefusal {
  readonly text: WordKey;
  readonly file: string;
}

/** Whether the page shows a file itself, by what the file is and not by its name. */
export function isPicture(contentType: string): boolean {
  return SHOWN_TYPES.includes(contentType);
}

/** Makes a picked file ready beside the ones that go already, or says why it can't go with them. */
export async function pickFile(file: File, picked: readonly PickedFile[]): Promise<PickedFile | FileRefusal> {
  if (picked.length >= FILE_COUNT) return { text: 'support.files_many', file: file.name };
  if (!FILE_EXTENSIONS.includes(extensionOf(file.name))) return { text: 'support.file_kind', file: file.name };
  if (file.size === 0) return { text: 'support.file_unread', file: file.name };

  const ready = await drawAgain(file);
  const size = picked.reduce((sum, other) => sum + other.content.size, ready.content.size);
  return size > FILES_SIZE ? { text: 'support.files_large', file: file.name } : ready;
}

/** The picked files as the API takes them. */
export function toUploads(files: readonly PickedFile[]): Promise<TicketUpload[]> {
  return Promise.all(files.map(async (file) => ({ fileName: file.name, content: base64Of(await readAddress(file.content)) })));
}

/** A picture's bytes as an address that a page may show: its policy lets in no other of the page's own. */
export function pictureAddress(content: Blob, contentType: string): Promise<string> {
  return readAddress(new Blob([content], { type: contentType }));
}

/** The width and height a picture is drawn at, no longer than the limit on either side. */
export function fitWithin(width: number, height: number, limit: number): { readonly width: number; readonly height: number } {
  const scale = Math.min(1, limit / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** What a name ends with, from its last dot, in small letters. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
}

async function drawAgain(file: File): Promise<PickedFile> {
  const whole = { name: file.name, content: file };
  const isPhoto = file.type === PHOTO_TYPE;
  if (!isPhoto && (file.size <= SMALLER_FROM || !SMALLER_TYPES.includes(file.type))) return whole;
  try {
    const picture = await createImageBitmap(file);
    const { width, height } = fitWithin(picture.width, picture.height, LONGEST_SIDE);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const drawing = canvas.getContext('2d');
    if (!drawing) return whole;

    // a JPEG has nothing to see through
    drawing.fillStyle = '#ffffff';
    drawing.fillRect(0, 0, width, height);
    drawing.drawImage(picture, 0, 0, width, height);
    picture.close();
    const drawn = await new Promise<Blob | null>((done) => canvas.toBlob(done, PHOTO_TYPE, QUALITY));
    if (!drawn || (drawn.size >= file.size && !isPhoto)) return whole;
    return { name: `${file.name.slice(0, file.name.lastIndexOf('.'))}.jpg`, content: drawn };
  } catch {
    // a picture that this browser can't draw goes as it is, and the shop judges it
    return whole;
  }
}

function readAddress(content: Blob): Promise<string> {
  return new Promise((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => failed(new Error('The file could not be read'));
    reader.readAsDataURL(content);
  });
}

const base64Of = (address: string): string => address.slice(address.indexOf(',') + 1);
