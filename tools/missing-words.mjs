#!/usr/bin/env node
/**
 * Lists the texts a language still lacks: the keys of src/dictionary/en.json that its own file does not have, each
 * with its English text. The shop shows English for them until they are written. The same for the names of what a
 * design can choose (src/design/labels), which a tool that edits designs shows in its own language.
 *
 *   npm run words                 every language
 *   npm run words -- fa de        these languages only
 *   npm run words -- --strict     ends with an error when a text is missing or wrong: for a step before a release
 *
 * It also names what is wrong in a file: a key English does not have (a text that was renamed or removed), and a
 * text whose values ({price}, {code}) are not the English text's.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folders = ['../src/dictionary', '../src/design/labels'].map((path) => fileURLToPath(new URL(path, import.meta.url)));
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const asked = args.filter((arg) => !arg.startsWith('--'));

const fields = (text) =>
  [...String(text).matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .sort()
    .join(',');

let open = 0;
for (const folder of folders) {
  const read = (code) => JSON.parse(readFileSync(join(folder, `${code}.json`), 'utf8'));
  const english = read('en');
  const keys = Object.keys(english);
  const languages = readdirSync(folder)
    .filter((file) => file.endsWith('.json'))
    .map((file) => basename(file, '.json'))
    .filter((code) => code !== 'en' && (asked.length === 0 || asked.includes(code)));

  console.log(`\n${folder}`);
  for (const code of asked.filter((code) => !languages.includes(code))) console.error(`No file for "${code}" in ${folder}`);

  for (const code of languages) {
    const words = read(code);
    const missing = keys.filter((key) => typeof words[key] !== 'string' || words[key].trim() === '');
    const unknown = Object.keys(words).filter((key) => !(key in english));
    const changed = keys.filter(
      (key) => typeof words[key] === 'string' && words[key].trim() !== '' && fields(words[key]) !== fields(english[key]),
    );
    open += missing.length + unknown.length + changed.length;

    console.log(`\n${code}: ${missing.length === 0 ? 'complete' : `${missing.length} of ${keys.length} texts are missing`}`);
    for (const key of missing) console.log(`  ${key}: ${JSON.stringify(english[key])}`);
    for (const key of unknown) console.log(`  not a key of en.json: ${key}`);
    for (const key of changed) console.log(`  other values than the English text (${fields(english[key]) || 'none'}): ${key}`);
  }

  console.log(`\n${languages.length} languages, ${keys.length} texts each.`);
}

process.exit(strict && open > 0 ? 1 : 0);
