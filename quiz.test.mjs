import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  checkTyped, emptyProgress, exercise, LEARNED, LIMIT, learnedCount, learningCount, lessonKey, makeOptions, mergeSaves,
  nextStep, record, recordLesson, recordSentence, resetLearning, sameSave, sentenceParts, soundKey, splitSentence,
} from './quiz.js';

const read = id => JSON.parse(readFileSync(new URL(`data/${id}.json`, import.meta.url)));
const words = read('pt-es');
const lessons = read('pt-es.lecciones');
const sentences = read('pt-es.oraciones');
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

test(`${id}: las oraciones se arman solo con palabras de la lista`, () => {
  const listed = new Set(words.map(w => w.word));
  const all = read(`${id}.oraciones`);
  assert.ok(all.length >= 200, String(all.length));
  for (const s of all) {
    const parts = sentenceParts(s);
    assert.equal(parts.map(g => g.map(p => p.text).join('')).join(' '), s.text);
    const asked = parts.flat().filter(p => p.word);
    assert.ok(asked.length >= 3 && asked.every(p => listed.has(p.word)), s.text);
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
    last = nextStep(words, [], [], p, last, T0).word.word;
    if (last === 'não') break;
    p = record(p, last, true, T0);
    gap++;
  }
  assert.ok(gap >= 1 && gap <= 4, String(gap));
});

test('se aprende en la misma sesión y se repasa al día, a los 3 y a los 7 días', () => {
  const only = words.slice(0, 1), id = only[0].word;
  let p = emptyProgress(), now = T0;
  const due = at => nextStep(words.slice(0, 2), [], [], { ...p, turn: 401 }, null, at).word.word === id;
  p = record(record(p, id, true, now), id, true, now);
  assert.equal(learnedCount(only, p), 0);
  p = record(p, id, true, now);
  assert.equal(learnedCount(only, p), 1);
  for (const days of [1, 3, 7, 16, 35, 90, 90]) {
    assert.equal(due(now + days * DAY - 1000), false, `${days}`);
    assert.equal(due(now + days * DAY), true, `${days}`);
    now += days * DAY;
    p = record(p, id, true, now);
  }
  p = record(p, id, false, now);
  assert.equal(learnedCount(only, p), 0);
  assert.equal(learningCount(only, p), 1);
});

// Juega `days` días de `turns` turnos; falla uno de cada `every`.
function play({ days, turns, every = Infinity, start = emptyProgress() }) {
  let p = start, last, n = 0, now = T0;
  const log = { kinds: {}, lessons: [], firstLearned: 0, late: 0, over: 0 };
  for (let day = 0; day < days; day++, now += DAY) {
    for (let i = 0; i < turns; i++) {
      const step = nextStep(words, lessons, sentences, p, last, now + i * 5000);
      if (step.lesson) {
        const kind = step.review ? 'repasoLeccion' : 'leccion';
        log.kinds[kind] = (log.kinds[kind] ?? 0) + 1;
        log.lessons.push(p.turn);
        p = recordLesson(p, step.lesson, true, now);
        last = null;
        continue;
      }
      if (step.sentence) {
        assert.ok(step.sentence.words.every(w => p.words[w][0] >= LEARNED));
        (log.sentences ??= []).push({ turn: p.turn, learned: learnedCount(words, p), text: step.sentence.text });
        p = recordSentence(p, now);
        last = null;
        continue;
      }
      const id = step.word.word;
      assert.notEqual(id, last);
      // Una nueva solo entra si hay sitio.
      if (!p.words[id]) assert.ok(learningCount(words, p) < LIMIT);
      const kind = exercise(step.word, p, true);
      log.kinds[kind] = (log.kinds[kind] ?? 0) + 1;
      p = record(p, last = id, ++n % every !== 0, now + i * 5000);
      log.over = Math.max(log.over, learningCount(words, p));
      if (!log.firstLearned && learnedCount(words, p)) log.firstLearned = n;
    }
  }
  return { p, now, ...log };
}

test('nunca entran nuevas con 16 en desarrollo, y la primera se aprende enseguida', () => {
  const r = play({ days: 1, turns: 100 });
  assert.ok(r.over <= LIMIT);
  assert.ok(r.firstLearned <= 25, String(r.firstLearned));
  assert.ok(learnedCount(words, r.p) >= 20, String(learnedCount(words, r.p)));
});

test('jugando cada día, con fallos, se avanza y no se olvida repasar', () => {
  const r = play({ days: 60, turns: 60, every: 8 });
  const learned = learnedCount(words, r.p);
  const overdue = words.filter(w => {
    const e = r.p.words[w.word];
    return e?.[0] === LEARNED && r.now - e[2] > 4 * DAY;
  }).length;
  console.log(`# 60 días: ${learned} aprendidas, ${overdue} atrasadas, máximo en desarrollo ${r.over}`);
  console.log(`# oraciones: ${r.sentences.length}, distintas ${new Set(r.sentences.map(s => s.text)).size}, la primera con ${r.sentences[0].learned} aprendidas`);
  assert.ok(r.sentences.every((s, i) => !i || s.turn - r.sentences[i - 1].turn >= 8));
  assert.ok(learned >= 250, String(learned));
  assert.ok(overdue <= 10, String(overdue));
  assert.ok(r.kinds.leer && r.kinds['oír'] && r.kinds.escribir && r.kinds.leccion === 12 && r.kinds.repasoLeccion);
  assert.ok(r.lessons.every((t, i) => !i || t - r.lessons[i - 1] >= 12));
});

test('quien ya tenía más de 16 conserva todo y baja del límite antes de recibir nuevas', () => {
  const start = { turn: 50, words: Object.fromEntries(words.slice(0, 30).map((w, i) => [w.word, [i % 3, 40 + i, T0 - 3600000]])) };
  const r = play({ days: 1, turns: 40, start });
  assert.ok(words.slice(0, 30).every(w => r.p.words[w.word]));
  assert.ok(learningCount(words, r.p) <= LIMIT, `${learningCount(words, r.p)} en desarrollo, ${learnedCount(words, r.p)} aprendidas`);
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

test('reiniciar vacía el desarrollo, respeta lo aprendido y no reaparece al sincronizar', () => {
  const [a, b, c] = words.map(w => w.word);
  const before = { turn: 20, words: { [a]: [2, 25, T0], [b]: [0, 23, 0], [c]: [4, 19, T0], '#x': [3, 5, T0] } };
  const after = resetLearning(words, before, T0 + 1000);
  assert.equal(learningCount(words, after), 0);
  assert.equal(learnedCount(words, after), 1);
  assert.deepEqual(after.words['#x'], before.words['#x']);
  assert.equal(exercise(words[0], after, true), 'leer');
  const round = { done: 0, streak: 0, at: 0 };
  for (const merged of [mergeSaves({ ...before, round }, { ...after, round }), mergeSaves({ ...after, round }, { ...before, round })]) {
    assert.equal(learningCount(words, merged), 0);
    assert.equal(learnedCount(words, merged), 1);
  }
  // Y se puede volver a aprender.
  assert.equal(nextStep(words, [], [], after, null, T0 + 2000, () => 0).word.word, a);
  const again = record(after, a, true, T0 + 3000);
  assert.equal(learningCount(words, mergeSaves({ ...before, round }, { ...again, round })), 1);
});
