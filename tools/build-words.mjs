// Genera data/<curso>.json: las 1000 palabras más frecuentes de data/<curso>.txt.
// Uso: node tools/build-words.mjs <curso> <lista-de-frecuencia.txt>
// Listas usadas: FrequencyWords (OpenSubtitles 2018), content/2018/
//   pt-es: pt_br/pt_br_50k.txt    fr-es: fr/fr_50k.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { wordsIn } from '../quiz.js';

const TOTAL = 1000;
const [course, frequencyFile] = process.argv.slice(2);
const root = new URL('..', import.meta.url);
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const rank = new Map();
readFileSync(frequencyFile, 'utf8').split('\n').forEach((line, i) => {
  const word = line.split(' ')[0];
  // La lista trae «sœur» y «soeur» por separado: son la misma palabra.
  if (word.includes('oe')) { const joined = word.replace('oe', 'œ'); if (!rank.has(joined)) rank.set(joined, i + 1); }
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

const top = [...words.values()].sort((a, b) => a.rank - b.rank).slice(0, TOTAL);
for (const [why, items] of Object.entries(skipped)) console.log(`${why} (${items.length}): ${items.join(', ')}`);
console.log(`candidatas: ${words.size}, elegidas: ${top.length}, último puesto: ${top.at(-1).rank}`);

const problems = [];
if (top.length < TOTAL) problems.push(`faltan ${TOTAL - top.length} palabras`);

// Frases de ejemplo: data/<curso>.frases.txt, una por línea: palabras|frase|traducción
const inside = (text, word) => new RegExp(`(?<![\\p{L}-])${word}(?![\\p{L}-])`, 'iu').test(text);
const sentences = new Map();
for (const line of readFileSync(new URL(`data/${course}.frases.txt`, root), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [targets, text, translation] = line.split('|');
  for (const word of targets.split(',')) {
    if (!translation || !inside(text, word)) problems.push(`frase sin «${word}»: ${line}`);
    else if (!sentences.has(word)) sentences.set(word, [text, translation]);
  }
}

// Orden de presentación, en tandas de 10: 5 de un tema y 5 de las más frecuentes.
const themes = readFileSync(new URL('data/temas.txt', root), 'utf8').split('\n')
  .map(line => line.split('|')).filter(([id]) => id === course)
  .map(([, name, list]) => ({ name, words: list.split(' ') }));
const left = new Map(top.map(w => [w.word, w]));
const order = [];
const introduce = (word, theme) => { order.push({ ...left.get(word), ...(theme && { theme }) }); left.delete(word); };
for (let turn = 0; left.size; turn++) {
  const theme = themes[turn % themes.length];
  for (const word of [...left.keys()].slice(0, 5)) introduce(word);
  for (const word of theme.words.filter(w => left.has(w)).slice(0, 5)) introduce(word, theme.name);
}
const list = order.map(({ word, answer, also, group, rank: place, theme }) => {
  const [text, translation] = sentences.get(word) ?? [];
  if (!text) problems.push(`sin frase: ${word}`);
  return { word, answer, also, group, rank: place, theme, text, translation };
});

// Oraciones para armar: las de data/<curso>.oraciones.txt y las de ejemplo que sirvan.
// Se piden las palabras de la lista. Las demás salen ya puestas, y solo pueden ser estas:
// se escriben como en español o son la forma corta de una palabra de la lista.
const GIVEN = {
  'pt-es': 'está de no que casa café para por este esta me se',
  'fr-es': "la à un de en que tu me te se j' c' l' n' d' s' m' t' qu' café",
}[course]?.split(' ') ?? [];
const listed = new Set(list.map(w => w.word));
const own = readFileSync(new URL(`data/${course}.oraciones.txt`, root), 'utf8').split('\n')
  .filter(line => line.trim() && !line.startsWith('#')).map(line => line.split('|'));
const build = new Map();
for (const [text, translation] of [...own, ...sentences.values()]) {
  const all = wordsIn(text);
  const asked = all.filter(w => listed.has(w));
  const fits = asked.length >= 3 && asked.length <= 7 && all.every(w => listed.has(w) || GIVEN.includes(w));
  if (fits) build.set(text, { text, translation, words: [...new Set(asked)] });
  else if (own.some(([t]) => t === text)) problems.push(`oración que no sirve: ${text}`);
}
console.log(`oraciones para armar: ${build.size}`);

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
writeFileSync(new URL(`data/${course}.json`, root), '[\n' + list.map(w => JSON.stringify(w)).join(',\n') + '\n]\n');
writeFileSync(new URL(`data/${course}.oraciones.json`, root), '[\n' + [...build.values()].map(s => JSON.stringify(s)).join(',\n') + '\n]\n');
