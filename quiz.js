// Lógica del juego, sin nada de pantalla.
const DAY = 86400000;
export const LEARNED = 3; // reconocida, entendida de oído y escrita, sin fallos en medio
export const LIMIT = 16; // con tantas en desarrollo no entran palabras nuevas
const SOON = [3, 5, 8]; // en desarrollo: turnos hasta repetir con 0, 1 y 2 aciertos seguidos
const DAYS = [1, 3, 7, 16, 35, 90]; // aprendida: días hasta cada repaso
const NEW_WINDOW = 3; // las nuevas salen casi en orden, para que los temas vayan juntos
const LESSON_WORDS = 8; // palabras vistas entre una lección nueva y la siguiente
const LESSON_GAP = 12; // turnos mínimos entre dos lecciones
const SENTENCE_GAP = 8; // y entre dos oraciones
const SENTENCE_KEY = '#oracion'; // [cuántas, turno de la última, momento]

const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

export function shuffle(list, rnd = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// progress = { turn, words: { palabra: [aciertosSeguidos, turnoEnQueToca, momento] } }
// (las guardadas antes de tener cuenta no llevan momento)
// Las lecciones van en el mismo sitio, con «#» delante: así se guardan y se juntan igual.
export const emptyProgress = () => ({ turn: 0, words: {} });

// Una palabra reiniciada guarda [0, 0, momento] en vez de borrarse: si se borrara,
// volvería al sincronizar con la cuenta o con otro dispositivo.
const wasReset = entry => entry[0] === 0 && entry[1] === 0;
export function entryOf(progress, { word }) {
  const entry = progress.words[word];
  return entry && !wasReset(entry) ? entry : undefined;
}

// Las palabras en desarrollo vuelven a ser nuevas. Lo aprendido y las lecciones no cambian.
export function resetLearning(words, progress, now = Date.now()) {
  const entries = { ...progress.words };
  for (const w of words) {
    const entry = entryOf(progress, w);
    if (entry && entry[0] < LEARNED) entries[w.word] = [0, 0, Math.max(now, (entry[2] ?? 0) + 1)];
  }
  return { ...progress, words: entries };
}

export const lessonKey = lesson => `#${lesson.id}`;

const waitDays = streak => DAYS[Math.min(Math.max(streak - LEARNED, 0), DAYS.length - 1)] * DAY;
const dueAt = entry => (entry[2] ?? 0) + waitDays(entry[0]);
const byDays = entry => entry[0] >= LEARNED;

// Decide qué toca: { lesson, review }, { sentence } o { word }.
export function nextStep(words, lessons, sentences, progress, last, now = Date.now(), rnd = Math.random) {
  const entry = w => entryOf(progress, w);
  const seen = words.filter(w => entry(w) && w.word !== last);

  const soon = seen.filter(w => !byDays(entry(w))).sort((a, b) => entry(a)[1] - entry(b)[1]);
  const ready = soon.filter(w => entry(w)[1] <= progress.turn);
  const later = seen.filter(w => byDays(entry(w))).sort((a, b) => dueAt(entry(a)) - dueAt(entry(b)));
  const review = later.length && dueAt(entry(later[0])) <= now ? later[0] : null;

  // 1. Lo fallado, a los pocos turnos.
  const missed = ready.find(w => entry(w)[0] === 0);
  if (missed) return { word: missed };

  // 2. Una lección corta de vez en cuando.
  const done = lessons.filter(l => progress.words[lessonKey(l)]);
  const lastLesson = Math.max(-LESSON_GAP, ...done.map(l => progress.words[lessonKey(l)][1]));
  if (progress.turn - lastLesson >= LESSON_GAP) {
    const fresh = lessons.find(l => !progress.words[lessonKey(l)]);
    const known = words.filter(entry).length;
    if (fresh && known >= LESSON_WORDS * (lessons.indexOf(fresh) + 1)) return { lesson: fresh, review: false };
    const old = done.find(l => dueAt(progress.words[lessonKey(l)]) <= now);
    if (old) return { lesson: old, review: true };
  }

  // 3. De vez en cuando, armar una oración en la que ya se conocen todas las palabras.
  if (progress.turn - (progress.words[SENTENCE_KEY]?.[1] ?? -SENTENCE_GAP) >= SENTENCE_GAP) {
    const known = sentences.filter(s => s.words.every(word => entryOf(progress, { word })?.[0] >= LEARNED));
    if (known.length) return { sentence: pick(known, rnd) };
  }

  // 4. Aprendidas que toca repasar, alternadas con las que están en desarrollo.
  if (review && progress.turn % 2) return { word: review };
  // Entre estas, primero las que están más cerca de aprenderse, para que se vayan cerrando.
  if (ready.length) return { word: ready.sort((a, b) => entry(b)[0] - entry(a)[0])[0] };
  if (review) return { word: review };

  // 5. Una nueva, solo si hay sitio. Si no, se adelanta la que antes toque.
  const fresh = words.filter(w => !entry(w) && w.word !== last);
  if (fresh.length && learningCount(words, progress) < LIMIT) return { word: pick(fresh.slice(0, NEW_WINDOW), rnd) };
  return { word: soon[0] ?? later[0] };
}

// Cada vez se pide un poco más: reconocer, oír, escribir.
export function exercise(word, progress, canListen) {
  const streak = entryOf(progress, word)?.[0] ?? 0;
  if (streak === 0) return 'leer';
  if (canListen && streak % 2 === 1) return 'oír';
  return streak === 1 || word.word.length < 3 ? 'leer' : 'escribir';
}

export function record(progress, word, right, now = Date.now()) {
  const streak = right ? (progress.words[word]?.[0] ?? 0) + 1 : 0;
  const turn = progress.turn + 1;
  return { turn, words: { ...progress.words, [word]: [streak, turn + (SOON[streak] ?? 0), now] } };
}

export function recordSentence(progress, now = Date.now()) {
  const turn = progress.turn + 1;
  const count = (progress.words[SENTENCE_KEY]?.[0] ?? 0) + 1;
  return { turn, words: { ...progress.words, [SENTENCE_KEY]: [count, turn, now] } };
}

export function recordLesson(progress, lesson, passed, now = Date.now()) {
  const key = lessonKey(lesson);
  const streak = passed ? Math.max(LEARNED - 1, progress.words[key]?.[0] ?? 0) + 1 : LEARNED;
  const turn = progress.turn + 1;
  return { turn, words: { ...progress.words, [key]: [streak, turn, now] } };
}

// Un guardado junta el avance y la ronda: { turn, words, round: { done, streak, at } }
const emptyRound = () => ({ done: 0, streak: 0, at: 0 });
const whole = n => Number.isInteger(n) && n >= 0;

// Descarta lo que no tenga la forma esperada.
export function cleanSave(save) {
  const words = {};
  for (const [word, entry] of Object.entries(save?.words ?? {})) {
    if (Array.isArray(entry) && whole(entry[0]) && whole(entry[1])) {
      words[word] = [entry[0], entry[1], whole(entry[2]) ? entry[2] : 0];
    }
  }
  const r = save?.round;
  const round = whole(r?.done) && whole(r?.streak) ? { done: r.done, streak: r.streak, at: whole(r.at) ? r.at : 0 } : emptyRound();
  return { turn: whole(save?.turn) ? save.turn : 0, words, round };
}

// Gana lo más reciente de cada palabra; si no se sabe, lo que más avance tenga.
// El orden da igual: mergeSaves(a, b) equivale a mergeSaves(b, a).
const newer = (a, b) => {
  for (const i of [2, 0, 1]) if (a[i] !== b[i]) return a[i] > b[i] ? a : b;
  return a;
};
export function mergeSaves(a, b) {
  const x = cleanSave(a), y = cleanSave(b);
  const words = { ...x.words };
  for (const [word, entry] of Object.entries(y.words)) {
    words[word] = Object.hasOwn(words, word) ? newer(words[word], entry) : entry;
  }
  const order = r => [r.streak, r.done, r.at];
  const round = newer(order(x.round), order(y.round));
  return { turn: Math.max(x.turn, y.turn), words, round: { streak: round[0], done: round[1], at: round[2] } };
}

export function sameSave(a, b) {
  const x = cleanSave(a), y = cleanSave(b);
  const keys = Object.keys(x.words);
  return x.turn === y.turn && keys.length === Object.keys(y.words).length
    && keys.every(k => String(x.words[k]) === String(y.words[k]))
    && ['done', 'streak', 'at'].every(k => x.round[k] === y.round[k]);
}

export const learnedCount = (words, progress) =>
  words.filter(w => (progress.words[w.word]?.[0] ?? 0) >= LEARNED).length;
export const learningCount = (words, progress) =>
  words.filter(w => entryOf(progress, w)?.[0] < LEARNED).length;

const meanings = w => [w.answer, ...w.also];
const overlap = (a, b) => meanings(a).some(m => meanings(b).includes(m));
export const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').toLowerCase();

// Forma aproximada de cómo suena. Junta de más a propósito: solo sirve para no poner
// «et» y «est», o «há» y «a», como opciones de la misma pregunta de escucha.
export function soundKey(word) {
  return plain(word).replace(/^h/, '').replace(/^c(?=[ei])/, 's')
    .replace(/(ais|ait|aient|ai|ez|er|ee|ees|es|est|et|e)$/, 'e').replace(/e?aux?$/, 'o')
    .replace(/[stxdpz]+$/, '').replace(/e$/, '').replace(/[stxdpz]+$/, '')
    .replace(/[ae][nm]/g, 'an') || plain(word)[0];
}

// Cuatro traducciones: la buena y tres del mismo tipo que no puedan ser correctas.
export function makeOptions(words, target, { heard = false } = {}, rnd = Math.random) {
  const chosen = [target];
  const pool = heard ? words.filter(w => soundKey(w.word) !== soundKey(target.word)) : words;
  const add = list => {
    for (const w of shuffle(list, rnd)) {
      if (chosen.length === 4) return;
      if (!chosen.some(c => overlap(c, w))) chosen.push(w);
    }
  };
  const sameGroup = pool.filter(w => w.group === target.group);
  // Misma terminación primero, para que el género o el plural no delaten la respuesta.
  add(sameGroup.filter(w => w.answer.at(-1) === target.answer.at(-1)));
  add(sameGroup);
  add(pool);
  return shuffle(chosen.map(w => w.answer), rnd);
}

// 'bien', 'tilde' (solo falla un acento), 'otra' (palabra correcta, pero no la que se pide) o 'mal'
export function checkTyped(typed, target, words) {
  const clean = typed.trim().toLowerCase().replace(/’/g, "'");
  if (clean === target.word) return 'bien';
  const other = words.find(w => w.word === clean);
  if (other) return overlap(other, target) ? 'otra' : 'mal';
  return plain(clean) === plain(target.word) ? 'tilde' : 'mal';
}

const TOKEN = /(aujourd'hui|\p{L}+(?:-\p{L}+)*'?)/iu;
export const wordsIn = text => text.toLowerCase().split(TOKEN).filter((_, i) => i % 2);

// La oración en grupos sin espacios: cada trozo es un hueco (`word`) o texto ya puesto.
// «J'ai faim.» con ai y faim: [[{text:"J'"}, {text:'ai', word:'ai'}], [{text:'faim', word:'faim'}, {text:'.'}]]
export function sentenceParts({ text, words }) {
  return text.split(' ').map(group => group.split(TOKEN).filter(Boolean).map(piece => {
    const word = piece.toLowerCase();
    return words.includes(word) ? { text: piece, word } : { text: piece };
  }));
}

// Parte la frase alrededor de la palabra: [antes, palabra, después]
export function splitSentence({ text, word }) {
  const found = new RegExp(`(?<![\\p{L}-])${word}(?![\\p{L}-])`, 'iu').exec(text);
  return [text.slice(0, found.index), found[0], text.slice(found.index + found[0].length)];
}
