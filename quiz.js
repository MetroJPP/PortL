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

// progress = { turn, words: { palabra: [aciertosSeguidos, turnoEnQueToca] } }
export const emptyProgress = () => ({ turn: 0, words: {} });

export function nextWord(words, progress, last, rnd = Math.random) {
  const seen = words.filter(w => progress.words[w.word] && w.word !== last)
    .sort((a, b) => progress.words[a.word][1] - progress.words[b.word][1]);
  if (seen.length && progress.words[seen[0].word][1] <= progress.turn) return seen[0];
  const fresh = words.filter(w => !progress.words[w.word]);
  return fresh.length ? pick(fresh.slice(0, NEW_WINDOW), rnd) : seen[0];
}

export function record(progress, word, right) {
  const streak = right ? (progress.words[word]?.[0] ?? 0) + 1 : 0;
  const turn = progress.turn + 1;
  const wait = INTERVALS[Math.min(streak, INTERVALS.length - 1)];
  return { turn, words: { ...progress.words, [word]: [streak, turn + wait] } };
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
