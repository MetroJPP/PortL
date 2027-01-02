// Lógica del juego, sin nada de pantalla.
export const LEARNED = 2; // aciertos seguidos para contar una palabra como aprendida
const INTERVALS = [3, 8, 60, 250, 5000]; // turnos hasta repetir, según aciertos seguidos
const NEW_WINDOW = 15; // las nuevas salen al azar entre las 15 más frecuentes sin ver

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
export const emptyProgress = () => ({ turn: 0, words: {} });

export function nextWord(words, progress, last, rnd = Math.random) {
  const seen = words.filter(w => progress.words[w.word] && w.word !== last)
    .sort((a, b) => progress.words[a.word][1] - progress.words[b.word][1]);
  if (seen.length && progress.words[seen[0].word][1] <= progress.turn) return seen[0];
  const fresh = words.filter(w => !progress.words[w.word]);
  return fresh.length ? pick(fresh.slice(0, NEW_WINDOW), rnd) : seen[0];
}

export function record(progress, word, right, now = Date.now()) {
  const streak = right ? (progress.words[word]?.[0] ?? 0) + 1 : 0;
  const turn = progress.turn + 1;
  const wait = INTERVALS[Math.min(streak, INTERVALS.length - 1)];
  return { turn, words: { ...progress.words, [word]: [streak, turn + wait, now] } };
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

const meanings = w => [w.answer, ...w.also];

// Cuatro traducciones: la buena y tres del mismo tipo que no puedan ser correctas.
export function makeOptions(words, target, rnd = Math.random) {
  const chosen = [target];
  const add = pool => {
    for (const w of shuffle(pool, rnd)) {
      if (chosen.length === 4) return;
      const clash = chosen.some(c => meanings(c).some(m => meanings(w).includes(m)));
      if (!clash) chosen.push(w);
    }
  };
  const sameGroup = words.filter(w => w.group === target.group);
  // Misma terminación primero, para que el género o el plural no delaten la respuesta.
  add(sameGroup.filter(w => w.answer.at(-1) === target.answer.at(-1)));
  add(sameGroup);
  add(words);
  return shuffle(chosen.map(w => w.answer), rnd);
}
