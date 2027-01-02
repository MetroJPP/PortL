import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  checkTyped, emptyProgress, exercise, learnedCount, lessonKey, makeOptions, mergeSaves,
  nextStep, record, recordLesson, sameSave, seenCount, soundKey, splitSentence,
} from './quiz.js';

const read = id => JSON.parse(readFileSync(new URL(`data/${id}.json`, import.meta.url)));
const words = read('pt-es');
const lessons = read('pt-es.lecciones');
const DAY = 86400000;

for (const id of ['pt-es', 'fr-es']) {
const words = read(id);

test(`${id}: hay 1000 palabras distintas, cada una con su frase`, () => {
  assert.equal(new Set(words.map(w => w.word)).size, 1000);
  for (const w of words) {
    assert.equal(splitSentence(w).join(''), w.text);
    assert.ok(w.text.length <= 50, w.text);
    // La traducción de la frase usa el mismo significado que se pregunta.
    const shown = w.answer.replace(/^me /, '').toLowerCase();
    assert.ok(w.translation.toLowerCase().includes(shown), `${w.word}: ${w.translation}`);
  }
});

test(`${id}: los temas van en grupos dentro de las primeras palabras`, () => {
  const first = words.slice(0, 200);
  assert.ok(new Set(first.map(w => w.theme).filter(Boolean)).size >= 10);
  assert.ok(first.filter(w => w.theme).length >= 70);
});

test(`${id}: las lecciones están completas`, () => {
  const all = read(`${id}.lecciones`);
  assert.equal(all.length, 12);
  assert.equal(new Set(all.map(l => l.id)).size, 12);
  for (const l of all) {
    assert.ok(l.title && l.text.length && l.examples.length && l.questions.length === 3, l.id);
    for (const q of l.questions) {
      assert.equal(q.prompt.split('___').length, 2, q.prompt);
      assert.equal(new Set(q.options).size, 3, q.prompt);
    }
  }
});

test(`${id}: al escuchar no hay dos opciones que suenen igual`, () => {
  for (const w of words) {
    const options = makeOptions(words, w, { heard: true });
    assert.equal(new Set(options).size, 4, w.word);
  }
});

test(`${id}: cada palabra tiene 4 opciones distintas y una sola correcta`, () => {
  for (const w of words) for (let i = 0; i < 20; i++) {
    const options = makeOptions(words, w);
    assert.equal(new Set(options).size, 4, w.word);
    assert.deepEqual(options.filter(o => [w.answer, ...w.also].includes(o)), [w.answer], w.word);
  }
});
}

test('suenan igual et/est, ces/ses, a/há, vert/verre', () => {
  for (const [a, b] of [['et', 'est'], ['parle', 'parles'], ['a', 'há'], ['à', 'a'], ['peux', 'peut'], ['sem', 'cem'], ['sans', 'cent']]) {
    assert.equal(soundKey(a), soundKey(b), `${a}/${b}`);
  }
  assert.notEqual(soundKey('chien'), soundKey('maison'));
});

const T0 = 1800000000000;
test('una palabra fallada vuelve a los pocos turnos', () => {
  let p = record(emptyProgress(), 'não', false, T0);
  let last = 'não', gap = 0;
  for (;;) {
    last = nextStep(words, [], p, last, T0).word.word;
    if (last === 'não') break;
    p = record(p, last, true, T0);
    gap++;
  }
  assert.ok(gap >= 1 && gap <= 4, String(gap));
});

test('el repaso vuelve al día, a los 3 y a los 7 días', () => {
  const only = words.slice(0, 1), id = only[0].word;
  let p = emptyProgress(), now = T0;
  const due = at => nextStep([...only, { ...words[1] }], [], { ...p, turn: 400 }, null, at).word.word === id;
  p = record(record(p, id, true, now), id, true, now);
  assert.equal(learnedCount(only, p), 0);
  for (const days of [1, 3, 7, 16, 35, 90, 90]) {
    assert.equal(due(now + days * DAY - 1000), false, `${days}`);
    assert.equal(due(now + days * DAY), true, `${days}`);
    now += days * DAY;
    p = record(p, id, true, now);
    assert.equal(learnedCount(only, p), 1);
  }
});

test('jugando un rato cada día salen palabras, lecciones y todos los ejercicios', () => {
  let p = emptyProgress(), last, now = T0;
  const kinds = {}, lessonTurns = [];
  for (let day = 0; day < 400 && seenCount(words, p) < 1000; day++, now += DAY) {
    for (let i = 0; i < 60; i++) {
      const step = nextStep(words, lessons, p, last, now + i * 5000);
      if (step.lesson) {
        kinds[step.review ? 'repasoLeccion' : 'leccion'] = (kinds[step.review ? 'repasoLeccion' : 'leccion'] ?? 0) + 1;
        lessonTurns.push(p.turn);
        p = recordLesson(p, step.lesson, true, now);
        last = null;
      } else {
        assert.notEqual(step.word.word, last);
        const kind = exercise(step.word, p, true);
        kinds[kind] = (kinds[kind] ?? 0) + 1;
        p = record(p, last = step.word.word, true, now + i * 5000);
      }
    }
  }
  assert.equal(seenCount(words, p), 1000);
  assert.ok(lessons.every(l => p.words[lessonKey(l)]));
  assert.ok(kinds.leer && kinds['oír'] && kinds.escribir && kinds.leccion === 12 && kinds.repasoLeccion);
  assert.ok(lessonTurns.every((t, i) => !i || t - lessonTurns[i - 1] >= 12));
});

test('sin audio no se pide escuchar', () => {
  for (const streak of [0, 1, 2, 3, 4]) {
    assert.notEqual(exercise(words[0], { words: { [words[0].word]: [streak, 0, 0] } }, false), 'oír');
  }
});

test('al escribir se perdona la tilde, no otra palabra', () => {
  const w = word => words.find(x => x.word === word);
  assert.equal(checkTyped(' Não ', w('não'), words), 'bien');
  assert.equal(checkTyped('nao', w('não'), words), 'tilde');
  assert.equal(checkTyped('avó', w('avô'), words), 'mal');
  assert.equal(checkTyped('conversar', w('falar'), words), 'otra');
  assert.equal(checkTyped('', w('falar'), words), 'mal');
  const fr = read('fr-es');
  assert.equal(checkTyped('coeur', fr.find(x => x.word === 'cœur'), fr), 'tilde');
  assert.equal(checkTyped('aujourd’hui', fr.find(x => x.word === "aujourd'hui"), fr), 'bien');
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
