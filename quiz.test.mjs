import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyProgress, learnedCount, makeOptions, mergeSaves, nextWord, record, sameSave } from './quiz.js';

const read = id => JSON.parse(readFileSync(new URL(`data/${id}.json`, import.meta.url)));
const words = read('pt-es');

for (const id of ['pt-es', 'fr-es']) {
const words = read(id);

test(`${id}: hay 1000 palabras distintas, ordenadas por frecuencia`, () => {
  assert.equal(new Set(words.map(w => w.word)).size, 1000);
  assert.ok(words.every((w, i) => w.answer && (!i || words[i - 1].rank < w.rank)));
});

test(`${id}: cada palabra tiene 4 opciones distintas y una sola correcta`, () => {
  for (const w of words) for (let i = 0; i < 20; i++) {
    const options = makeOptions(words, w);
    assert.equal(new Set(options).size, 4, w.word);
    assert.deepEqual(options.filter(o => [w.answer, ...w.also].includes(o)), [w.answer], w.word);
  }
});
}

test('una palabra fallada vuelve pronto y dos aciertos la dan por aprendida', () => {
  let p = record(emptyProgress(), 'não', false);
  let last = 'não', gap = 0;
  while ((last = nextWord(words, p, last).word) !== 'não') { p = record(p, last, true); gap++; }
  assert.ok(gap >= 1 && gap <= 4, String(gap));
  p = record(p, 'não', true);
  assert.equal(learnedCount(words.filter(w => w.word === 'não'), p), 0);
  p = record(p, 'não', true);
  assert.equal(learnedCount(words.filter(w => w.word === 'não'), p), 1);
});

test('acertando siempre se llega a ver las 1000 sin repetir dos seguidas', () => {
  let p = emptyProgress(), last;
  for (let i = 0; i < 6000 && learnedCount(words, p) < 1000; i++) {
    const w = nextWord(words, p, last).word;
    assert.notEqual(w, last);
    p = record(p, last = w, true);
  }
  assert.equal(learnedCount(words, p), 1000);
});

test('al juntar dos dispositivos gana lo más reciente y nada se pierde', () => {
  const viejo = { turn: 9, words: { não: [2, 69], eu: [1, 12] } }; // guardado sin momento
  const a = { turn: 12, words: { eu: [2, 72, 500], ele: [0, 15, 900] }, round: { done: 3, streak: 0, at: 900 } };
  const b = { turn: 30, words: { ele: [1, 38, 700], ela: [1, 37, 800] }, round: { done: 7, streak: 4, at: 800 } };
  const all = mergeSaves(mergeSaves(viejo, a), b);
  assert.deepEqual(all.words, { não: [2, 69, 0], eu: [2, 72, 500], ele: [0, 15, 900], ela: [1, 37, 800] });
  assert.deepEqual(all.round, { done: 3, streak: 0, at: 900 });
  assert.equal(all.turn, 30);
  assert.ok(sameSave(all, mergeSaves(b, mergeSaves(a, viejo))));
  assert.ok(sameSave(all, mergeSaves(all, all)));
  assert.ok(sameSave(mergeSaves(null, viejo), viejo));
  assert.deepEqual(mergeSaves({ words: { x: 'mal' }, turn: -1 }, null), { turn: 0, words: {}, round: { done: 0, streak: 0, at: 0 } });
});
