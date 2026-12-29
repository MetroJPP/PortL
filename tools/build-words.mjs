// Genera data/<curso>.json: las 1000 palabras más frecuentes de data/<curso>.txt.
// Uso: node tools/build-words.mjs <curso> <lista-de-frecuencia.txt>
// Listas usadas: FrequencyWords (OpenSubtitles 2018), content/2018/
//   pt-es: pt_br/pt_br_50k.txt    fr-es: fr/fr_50k.txt
import { readFileSync, writeFileSync } from 'node:fs';

const TOTAL = 1000;
const [course, frequencyFile] = process.argv.slice(2);
const root = new URL('..', import.meta.url);
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const rank = new Map();
readFileSync(frequencyFile, 'utf8').split('\n').forEach((line, i) => {
  const word = line.split(' ')[0];
  if (word && !rank.has(word)) rank.set(word, i + 1);
});

const words = new Map();
const skipped = { duplicada: [], identica: [], sinFrecuencia: [] };
let group = '';
for (const line of readFileSync(new URL(`data/${course}.txt`, root), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  const header = line.match(/^\[(.+)\]$/);
  if (header) { group = header[1]; continue; }
  for (const entry of line.split(';').map(s => s.trim()).filter(Boolean)) {
    const [word, meanings] = entry.split('=');
    const [answer, ...also] = meanings.split('/');
    if (words.has(word)) skipped.duplicada.push(word);
    // "casa = casa" no enseña nada: fuera las que se escriben igual en español.
    else if (plain(word) === plain(answer)) skipped.identica.push(word);
    else if (!rank.has(word)) skipped.sinFrecuencia.push(word);
    else words.set(word, { word, answer, also, group, rank: rank.get(word) });
  }
}

const list = [...words.values()].sort((a, b) => a.rank - b.rank).slice(0, TOTAL);
for (const [why, items] of Object.entries(skipped)) console.log(`${why} (${items.length}): ${items.join(', ')}`);
console.log(`candidatas: ${words.size}, elegidas: ${list.length}, último puesto: ${list.at(-1).rank}`);
if (list.length < TOTAL) { console.error(`Faltan ${TOTAL - list.length} palabras`); process.exit(1); }
writeFileSync(new URL(`data/${course}.json`, root), '[\n' + list.map(w => JSON.stringify(w)).join(',\n') + '\n]\n');
