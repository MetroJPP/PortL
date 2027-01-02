import { animate, celebrate, sounds, vibrate } from './effects.js';
import { createCloud } from './cloud.js';
import {
  LEARNED, checkTyped, emptyProgress, entryOf, exercise, learnedCount, learningCount, makeOptions, mergeSaves,
  nextStep, record, recordLesson, recordSentence, resetLearning, sentenceParts, shuffle, splitSentence,
} from './quiz.js';

// Para añadir otro idioma: su lista en data/ y una línea aquí.
const COURSES = [
  { id: 'pt-es', name: 'Portugués', voice: 'pt-BR' },
  { id: 'fr-es', name: 'Francés', voice: 'fr-FR' },
];
const COURSE_KEY = 'portl:idioma';
const $ = id => document.getElementById(id);

// Cada idioma guarda su avance por separado.
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(`portl:${course.id}`));
    if (saved?.words && Number.isInteger(saved.turn)) return saved;
  } catch { /* sin almacenamiento: se juega igual, sin guardar */ }
  return emptyProgress();
}
function save() {
  try { localStorage.setItem(`portl:${course.id}`, JSON.stringify(progress)); } catch { /* ídem */ }
}

// Ronda y racha van aparte del avance de las palabras.
const ROUND = 10;
const SENTENCE_REST = 80; // turnos hasta poder repetir la misma oración
function loadRound() {
  try {
    const saved = JSON.parse(localStorage.getItem(`portl:ronda:${course.id}`));
    if (Number.isInteger(saved?.done) && Number.isInteger(saved.streak)) {
      return { done: saved.done % ROUND, streak: saved.streak, at: saved.at ?? 0 };
    }
  } catch { /* ídem */ }
  return { done: 0, streak: 0, at: 0 };
}
function saveRound() {
  try { localStorage.setItem(`portl:ronda:${course.id}`, JSON.stringify(round)); } catch { /* ídem */ }
}

const canSpeak = 'speechSynthesis' in window;
const readSwitch = key => { try { return localStorage.getItem(key) !== 'no'; } catch { return true; } };
let autoPlay = readSwitch('portl:audio-inicio');
let effects = readSwitch('portl:efectos');

let remembered;
try { remembered = COURSES.find(c => c.id === localStorage.getItem(COURSE_KEY)); } catch { /* ídem */ }
let course = remembered ?? COURSES[0];
let alone = false; // eligió jugar sin esperar a la cuenta
let words = [];
let lessons = [];
let sentences = [];
const shown = new Map(); // oración: turno en que salió, para no repetirla enseguida
let progress = emptyProgress();
let round = { done: 0, streak: 0, at: 0 };
let beforeMiss = null; // para poder anular un fallo
let current = null; // palabra en pantalla; null durante una lección
let mode = 'leer'; // 'leer', 'oír' o 'escribir'
let lesson = null; // { data, index, misses } durante una lección
let answered = false;
let onNext = () => {};
let onUndo = () => {};
let spoken = ''; // lo que dice el botón de escuchar
let touched = false; // el iPhone no deja sonar nada hasta el primer toque
let muted = false; // «Ahora no puedo oír»
let nextTimer = 0;

const STATUS = {
  guardando: 'Guardando…',
  cuenta: 'Avance guardado en tu cuenta',
  'sin-conexion': 'Sin conexión. Guardado aquí, se subirá solo',
  dispositivo: 'Avance guardado en este dispositivo',
};
const cloud = createCloud({
  onStatus: status => { $('saved').textContent = STATUS[status]; },
  // Llega avance de otro dispositivo: se suma al de aquí sin cortar la pregunta.
  onRemote(id, remote, replace = false) {
    if (id !== course.id || !words.length) return;
    const merged = replace ? { ...remote, round } : mergeSaves({ ...progress, round }, remote);
    progress = { turn: merged.turn, words: merged.words };
    if (!answered) round = { ...merged.round, done: merged.round.done % ROUND };
    save();
    saveRound();
    showScore();
  },
});
const toCloud = () => cloud.save(course.id, { ...progress, round });

function showScore() {
  $('score').textContent = `${learnedCount(words, progress)} aprendidas, ${learningCount(words, progress)} en desarrollo`;
  $('streak').textContent = round.streak > 1 ? `Racha de ${round.streak}` : '';
  $('round').setAttribute('aria-valuenow', round.done);
  [...$('round').children].forEach((tile, i) => tile.classList.toggle('done', i < round.done));
}

const element = (tag, text, className) => {
  const made = document.createElement(tag);
  if (text) made.textContent = text;
  if (className) made.className = className;
  if (tag === 'button') made.type = 'button';
  return made;
};

// Decide la app: repaso, palabra nueva o lección.
function ask() {
  clearTimeout(nextTimer);
  if (round.done >= ROUND) { round = { ...round, done: 0, at: Date.now() }; saveRound(); showScore(); }
  const unseen = sentences.filter(s => !(progress.turn - shown.get(s.text) < SENTENCE_REST));
  const step = nextStep(words, lessons, unseen, progress, current?.word);
  beforeMiss = null;
  if (step.lesson) startLesson(step.lesson, step.review);
  else if (step.sentence) askSentence(step.sentence);
  else askWord(step.word);
}

// Pinta la parte de arriba. `title` es lo grande; `sentence` y `translation`, la frase.
function showTop({ hint = '', title, big = true, foreign = true, sentence = [], translation = '', hidden = false }) {
  $('hint').textContent = hint;
  $('word').textContent = title;
  $('word').lang = foreign ? course.voice : 'es';
  $('word').classList.toggle('phrase', !big);
  $('word').style.setProperty('--letters', Math.max(title.length, 3));
  animate($('word'), [{ transform: 'translateY(28px) scale(.9)' }, { transform: 'none' }], 600);
  const [before, middle, after] = sentence;
  $('sentence').replaceChildren(...(middle ? [before, element('b', middle), after] : []));
  $('sentence').lang = course.voice;
  $('translation').textContent = translation;
  for (const id of ['sentence', 'translation']) $(id).classList.toggle('unseen', hidden === true || hidden === id);
}

function showBottom(feedback, content, buttons = null) {
  answered = false;
  $('feedback').textContent = feedback;
  $('options').replaceChildren(...content);
  $('saved').hidden = Boolean(buttons);
  $('after').hidden = !buttons;
  if (buttons) setButtons(buttons);
}

// Como mucho dos botones abajo: el discreto y el principal.
function setButtons({ quiet, onQuiet, main, onMain, focus = true }) {
  $('after').hidden = false;
  $('saved').hidden = true;
  $('undo').hidden = !quiet;
  $('undo').textContent = quiet ?? '';
  onUndo = onQuiet;
  $('next').hidden = !main;
  $('next').textContent = main ?? '';
  onNext = onMain;
  if (main && focus) $('next').focus({ preventScroll: true });
}

function optionButtons(texts, rightText, onAnswer) {
  return texts.map(text => {
    const button = element('button', text);
    button.dataset.answer = text;
    button.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      for (const b of $('options').children) {
        b.setAttribute('aria-disabled', 'true');
        if (b.dataset.answer === rightText) mark(b, 'right', 'Correcta');
      }
      const right = text === rightText;
      if (!right) mark(button, 'wrong', 'Tu respuesta');
      onAnswer(right, button);
    });
    return button;
  });
}

function mark(button, className, label) {
  button.classList.add(className);
  button.append(element('span', label));
}

// --- Palabras ---

function askWord(word) {
  current = word;
  lesson = null;
  mode = exercise(word, progress, canSpeak && autoPlay && touched && !muted);
  drawWord();
}

function drawWord() {
  const word = current;
  const isNew = !entryOf(progress, word);
  const sentence = splitSentence(word);
  spoken = word.word;
  $('listen').hidden = !canSpeak || mode === 'escribir';
  $('listen').classList.toggle('loud', mode === 'oír');
  if (mode === 'escribir') {
    sentence[1] = '_'.repeat(Math.min(word.word.length, 12));
    showTop({ hint: 'Escríbela', title: word.answer, foreign: false, sentence, translation: word.translation });
    showBottom(`¿Cómo se dice? Empieza por «${word.word[0]}»`, [typingForm()], {
      quiet: 'No lo sé', onQuiet: () => answerTyped(''), main: 'Comprobar', onMain: () => $('typing').requestSubmit(), focus: false,
    });
    return;
  }
  if (mode === 'oír') showTop({ hint: 'Solo oído', title: 'Escucha', foreign: false, sentence, translation: word.translation, hidden: true });
  else {
    const hint = isNew ? `Palabra nueva${word.theme ? `: ${word.theme.toLowerCase()}` : ''}` : '';
    showTop({ hint, title: word.word, sentence, translation: word.translation, hidden: 'translation' });
  }
  const options = makeOptions(words, word, { heard: mode === 'oír' });
  showBottom('¿Qué significa?', optionButtons(options, word.answer, answerWord), mode === 'oír' && {
    quiet: 'Ahora no puedo oír',
    onQuiet() { if (!answered) { muted = true; mode = 'leer'; drawWord(); } },
  });
  if (mode === 'oír' || autoPlay) say(spoken);
}

function typingForm() {
  const form = element('form');
  form.id = 'typing';
  const input = element('input');
  input.id = 'typed';
  Object.assign(input, { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, lang: course.voice, enterKeyHint: 'done' });
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('aria-labelledby', 'feedback');
  form.append(input);
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (input.value.trim()) answerTyped(input.value);
    else input.focus();
  });
  return form;
}

function answerTyped(typed) {
  if (answered) return;
  const input = $('typed');
  const result = typed ? checkTyped(typed, current, words) : 'mal';
  if (result === 'otra') {
    $('feedback').textContent = `También vale, pero busco otra que empieza por «${current.word[0]}»`;
    input.select();
    return;
  }
  answered = true;
  input.readOnly = true;
  input.blur();
  if (!typed) input.value = current.word;
  input.className = typed && result === 'mal' ? 'wrong' : 'right';
  answerWord(result !== 'mal', input, result === 'tilde' ? `¡Bien! Con su tilde: ${current.word}` : '');
}

function answerWord(right, target, praise) {
  const word = current;
  const wasNew = !entryOf(progress, word);
  const before = { entry: progress.words[word.word], round };
  progress = record(progress, word.word, right);
  score(right);

  // Con la respuesta ya dada, se ve todo: la palabra, su frase y la traducción.
  if (mode !== 'leer') {
    $('word').textContent = word.word;
    $('word').lang = course.voice;
    $('word').style.setProperty('--letters', Math.max(word.word.length, 3));
  }
  const [start, middle, end] = splitSentence(word);
  $('sentence').replaceChildren(start, element('b', middle), end);
  for (const id of ['sentence', 'translation']) $(id).classList.remove('unseen');
  $('listen').hidden = !canSpeak;
  $('listen').classList.remove('loud');
  spoken = word.text;

  if (right) {
    toCloud();
    const learned = progress.words[word.word][0] === LEARNED;
    const pause = cheer(target, praise || (learned ? '¡Palabra aprendida!' : '¡Muy bien!'));
    if (wasNew || praise) {
      // La primera vez hay tiempo para leer la frase con calma.
      if (autoPlay) nextTimer = setTimeout(() => say(word.text), 500);
      setButtons({ main: 'Siguiente', onMain: ask });
    } else {
      $('after').hidden = true;
      $('saved').hidden = false;
      nextTimer = setTimeout(ask, pause);
    }
  } else {
    beforeMiss = before; // el fallo se sube al seguir, por si se anula
    sad(target, mode === 'escribir' ? `Se escribe «${word.word}».` : `Casi. Significa «${word.answer}».`);
    if (autoPlay) nextTimer = setTimeout(() => say(word.text), 600);
    setButtons({ quiet: 'No contar este fallo', onQuiet: undoMiss, main: 'Siguiente', onMain: () => { toCloud(); ask(); } });
  }
}

function undoMiss() {
  if (!beforeMiss) return;
  const entries = { ...progress.words };
  if (beforeMiss.entry) entries[current.word] = beforeMiss.entry;
  else delete entries[current.word];
  progress = { turn: progress.turn - 1, words: entries };
  round = beforeMiss.round;
  save();
  saveRound();
  showScore();
  ask();
}

// --- Lecciones: una explicación corta y tres preguntas ---

function startLesson(data, review) {
  current = null;
  lesson = { data, index: 0, misses: 0 };
  $('listen').hidden = true;
  if (review) return askLesson();
  showTop({ hint: 'Un minuto de gramática', title: data.title, big: false, foreign: false });
  const examples = data.examples.map(([text, translation]) => {
    const line = element(canSpeak ? 'button' : 'div', '', 'example');
    const foreign = element('b', text);
    foreign.lang = course.voice;
    line.append(foreign, element('small', translation));
    if (canSpeak) line.addEventListener('click', () => say(text));
    return line;
  });
  showBottom('Así funciona', [...data.text.map(t => element('p', t)), ...examples], { main: 'Entendido', onMain: askLesson, focus: false });
}

function askLesson() {
  const { data, index } = lesson;
  const question = data.questions[index];
  const [start, end] = question.prompt.split('___');
  showTop({ hint: `${data.title} (${index + 1} de ${data.questions.length})`, title: `${start}____${end}`, big: false, translation: question.es });
  $('listen').hidden = true;
  const right = question.options[0];
  showBottom('¿Qué falta?', optionButtons(shuffle(question.options), right, (ok, button) => {
    const full = `${start}${right}${end}`.replace(/' /g, "'");
    $('word').textContent = full;
    spoken = full;
    $('listen').hidden = !canSpeak;
    if (autoPlay) say(full);
    if (!ok) lesson.misses++;
    const last = index === data.questions.length - 1;
    const go = () => { lesson.index++; if (last) ask(); else askLesson(); };
    if (last) {
      progress = recordLesson(progress, data, lesson.misses < 2);
      score(ok);
      toCloud();
    }
    if (ok) {
      const pause = last ? cheer(button, '¡Lección completa!') : (praiseOnly(button), 1800);
      nextTimer = setTimeout(go, Math.max(pause, 1800));
    } else {
      sad(button, `Casi. Aquí va «${right}».`);
      setButtons({ main: 'Siguiente', onMain: go });
    }
  }));
}

// --- Oraciones: ordenar palabras ya aprendidas ---

function askSentence(data) {
  current = null;
  lesson = null;
  shown.set(data.text, progress.turn);
  $('listen').hidden = true;
  showTop({ hint: 'Arma la oración', title: data.translation, big: false, foreign: false });

  const line = element('div', '', 'line');
  const tray = element('div', '', 'tray');
  line.lang = tray.lang = course.voice;
  const slots = [];
  for (const group of sentenceParts(data)) {
    const box = element('span');
    for (const { text, word } of group) {
      const piece = element(word ? 'button' : 'b', word ? '' : text);
      box.append(piece);
      if (!word) continue;
      const slot = { piece, text, word, tile: null, fixed: false };
      piece.className = 'slot';
      piece.setAttribute('aria-label', 'Hueco');
      piece.addEventListener('click', () => { if (!answered && !slot.fixed) put(slot, null); });
      slots.push(slot);
    }
    line.append(box);
  }
  // Pone una ficha en un hueco, o la devuelve abajo.
  const put = (slot, tile) => {
    if (slot.tile) slot.tile.classList.remove('used');
    slot.tile = tile;
    tile?.classList.add('used');
    slot.piece.textContent = tile?.textContent ?? '';
    slot.piece.setAttribute('aria-label', tile?.textContent ?? 'Hueco');
  };
  const fix = slot => { slot.fixed = true; slot.piece.textContent = slot.text; slot.piece.classList.add('right'); };
  const order = slots.map(s => s.word);
  let mixed = shuffle(order);
  if (mixed.join() === order.join()) mixed = [...order.slice(1), order[0]];
  for (const word of mixed) {
    const tile = element('button', word);
    tile.addEventListener('click', () => {
      const free = slots.find(s => !s.tile);
      if (answered || !free) return;
      put(free, tile);
      animate(free.piece, [{ transform: 'translateY(14px)' }, { transform: 'none' }], 350);
    });
    tray.append(tile);
  }

  const finish = right => {
    answered = true;
    slots.forEach(fix);
    tray.classList.add('unseen');
    progress = recordSentence(progress);
    score(right);
    toCloud();
    spoken = data.text;
    $('listen').hidden = !canSpeak;
    if (right) cheer(line, '¡Oración completa!'); else sad(line, 'Se dice así.');
    if (autoPlay) nextTimer = setTimeout(() => say(data.text), 500);
    setButtons({ main: 'Siguiente', onMain: ask });
  };
  const check = () => {
    if (slots.some(s => !s.tile)) { $('feedback').textContent = 'Toca las palabras que faltan'; return; }
    const wrong = slots.filter(s => s.tile.textContent !== s.word);
    if (!wrong.length) return finish(true);
    // Puede haber otro orden válido: no cuenta como fallo, se quedan las que encajan.
    for (const s of slots) if (!s.fixed && !wrong.includes(s)) fix(s);
    for (const s of wrong) put(s, null);
    sad(line, 'Casi. Las verdes ya están en su sitio');
  };
  showBottom('Toca las palabras en orden', [line, tray], {
    quiet: 'No lo sé', onQuiet: () => finish(false), main: 'Comprobar', onMain: check, focus: false,
  });
}

// --- Puntos, sonidos y animaciones ---

function score(right) {
  round = right
    ? { done: round.done + 1, streak: round.streak + 1, at: Date.now() }
    : { ...round, streak: 0, at: Date.now() };
  save();
  saveRound();
  showScore();
}

function praiseOnly(target, text = '¡Muy bien!') {
  $('feedback').textContent = text;
  animate(target, [{ transform: 'scale(.94)' }, { transform: 'none' }], 600);
  if (effects) { sounds.right(Math.max(round.streak, 1)); vibrate(15); }
}

// Devuelve cuánto esperar antes de seguir.
function cheer(target, text) {
  const roundDone = round.done >= ROUND;
  $('feedback').textContent = roundDone ? '¡Ronda completa!' : text;
  animate(target, [{ transform: 'scale(.94)' }, { transform: 'none' }], 600);
  // El azulejo de este acierto se coloca girando; con los diez, se recorre toda la fila.
  const tiles = [...$('round').children];
  animate(tiles[round.done - 1], [{ transform: 'scale(1.5) rotate(-90deg)' }, { transform: 'none' }], 700);
  if (roundDone) {
    tiles.forEach((tile, i) => setTimeout(() => animate(tile, [{ transform: 'translateY(-14px)' }, { transform: 'none' }], 600), 350 + i * 45));
    celebrate($('round'));
  }
  if (effects) {
    if (roundDone) sounds.round(); else sounds.right(round.streak);
    vibrate(roundDone ? [20, 50, 20, 50, 40] : 15);
  }
  return roundDone ? 1900 : 1500;
}

function sad(target, text) {
  $('feedback').textContent = text;
  animate(target, [{ transform: 'translateX(-14px)' }, { transform: 'none' }], 500);
  if (effects) { sounds.wrong(); vibrate([30, 60, 30]); }
}

$('round').append(...Array.from({ length: ROUND }, () => document.createElement('i')));

$('next').addEventListener('click', () => { if (effects && answered) sounds.tap(); onNext(); });
$('undo').addEventListener('click', () => { if (effects && answered) sounds.tap(); onUndo(); });
$('sentence').addEventListener('click', () => { if (current && (mode !== 'escribir' || answered)) say(current.text); });

addEventListener('keydown', e => {
  if (e.key === 'Escape') toggleSound(false);
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches('select, input')) return;
  if (/^[1-4]$/.test(e.key)) $('options').querySelectorAll('button[data-answer]')[e.key - 1]?.click();
});

// Sin esto, el iPhone no muestra el hundido de los botones al tocarlos.
document.addEventListener('touchstart', () => {}, { passive: true });
addEventListener('click', () => { touched = true; }, { capture: true, once: true });

function toggleSound(open) {
  $('sound-panel').hidden = !open;
  $('sound').setAttribute('aria-expanded', open);
  askReset(false);
}
$('sound').addEventListener('click', () => toggleSound($('sound-panel').hidden));
document.addEventListener('click', e => { if (!e.target.closest('.sound')) toggleSound(false); });

// Dos toques: el primero explica qué pasará y el segundo lo hace.
let confirming = false;
function askReset(on) {
  const count = learningCount(words, progress);
  confirming = on;
  $('reset').disabled = !count;
  $('reset').classList.toggle('danger', on);
  $('reset').textContent = on ? `Sí, reiniciar ${count}` : 'Reiniciar desarrollo';
  $('reset-note').textContent = on
    ? 'Volverán a ser nuevas. Las aprendidas no cambian.'
    : count ? `${count} en desarrollo en ${course.name.toLowerCase()}` : 'No hay palabras en desarrollo';
}
$('reset').addEventListener('click', () => {
  if (!confirming) return askReset(true);
  progress = resetLearning(words, progress);
  beforeMiss = null;
  save();
  showScore();
  toCloud();
  toggleSound(false);
  if (current) ask(); // una lección a medias sigue donde estaba
});

function setSwitch(id, key, on) {
  $(id).setAttribute('aria-checked', on);
  try { localStorage.setItem(key, on ? 'si' : 'no'); } catch { /* ídem */ }
}
$('effects').setAttribute('aria-checked', effects);
$('effects').addEventListener('click', () => {
  effects = !effects;
  setSwitch('effects', 'portl:efectos', effects);
  if (effects) sounds.right(1);
});

function say(text) {
  if (!canSpeak) return;
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = course.voice;
  speech.rate = 0.9;
  speechSynthesis.speak(speech);
}

if (canSpeak) {
  $('auto').setAttribute('aria-checked', autoPlay);
  $('listen').addEventListener('click', () => spoken && say(spoken));
  $('auto').addEventListener('click', () => {
    autoPlay = !autoPlay;
    muted = false;
    setSwitch('auto', 'portl:audio-inicio', autoPlay);
    if (autoPlay && spoken && !$('listen').hidden) say(spoken);
    else speechSynthesis.cancel();
  });
  // El iPhone no deja hablar a la página hasta el primer toque: una voz muda en ese toque
  // da permiso para que las palabras siguientes suenen solas.
  addEventListener('click', () => {
    if (!autoPlay || speechSynthesis.speaking || speechSynthesis.pending) return;
    const silent = new SpeechSynthesisUtterance(' ');
    silent.volume = 0;
    speechSynthesis.speak(silent);
  }, { once: true });
} else {
  $('auto').hidden = true;
}

async function openCourse(chosen) {
  clearTimeout(nextTimer);
  if (beforeMiss) { toCloud(); beforeMiss = null; }
  words = [];
  lesson = null;
  spoken = '';
  course = chosen;
  document.documentElement.dataset.course = course.id; // colores y azulejo de cada idioma
  current = null;
  $('course').value = course.id;
  showTop({ title: '…' });
  $('listen').hidden = true;
  $('score').textContent = $('streak').textContent = '';
  $('options').replaceChildren();
  $('after').hidden = true;
  $('feedback').textContent = 'Cargando palabras…';
  try {
    const [loaded, loadedLessons, loadedSentences] = await Promise.all(['', '.lecciones', '.oraciones'].map(async name => {
      const response = await fetch(`data/${chosen.id}${name}.json`);
      if (!response.ok) throw new Error(response.status);
      return response.json();
    }));
    if (course !== chosen) return; // se cambió de idioma mientras cargaba
    words = loaded;
    lessons = loadedLessons;
    sentences = loadedSentences;
    shown.clear();
    progress = load();
    round = loadRound();
    cloud.open(course.id, { ...progress, round });
    if (!Object.keys(progress.words).length && window.claude?.use) {
      // Aquí no hay nada guardado: puede estar en la cuenta. Nunca se empieza de cero sin mirar.
      if (alone) cloud.playBlind(chosen.id);
      else await fromAccount(() => cloud.checked(chosen.id), () => cloud.playBlind(chosen.id));
      if (course !== chosen) return;
    }
    showScore();
    ask();
  } catch {
    if (course !== chosen) return;
    $('feedback').textContent = 'No se pudieron cargar las palabras. Revisa tu conexión y recarga la página.';
  }
}

// Espera a la cuenta. Si tarda o falla, lo dice; sigue en cuanto conteste o si se decide jugar igual.
function fromAccount(read, onSkip = () => {}) {
  $('feedback').textContent = 'Buscando tu avance…';
  const opening = course;
  return new Promise(done => {
    const complain = () => {
      if (course !== opening) return;
      showTop({ title: 'No pude abrir tu avance', big: false, foreign: false });
      showBottom('Lo guardado en tu cuenta sigue ahí. Revisa tu conexión y vuelve a intentarlo.', [], {
        quiet: 'Jugar sin mi avance', onQuiet() { onSkip(); done(null); },
        main: 'Reintentar', onMain: () => location.reload(),
      });
    };
    const slow = setTimeout(complain, 10000);
    read().then(done, complain).finally(() => clearTimeout(slow));
  });
}

$('course').append(...COURSES.map(c => new Option(c.name, c.id)));
$('course').addEventListener('change', () => {
  const chosen = COURSES.find(c => c.id === $('course').value);
  try { localStorage.setItem(COURSE_KEY, chosen.id); } catch { /* ídem */ }
  remembered = chosen;
  alone = false;
  cloud.rememberCourse(chosen.id);
  openCourse(chosen);
});

// Sin idioma recordado en el navegador, se abre el último que diga la cuenta.
async function start() {
  if (!remembered && window.claude?.use) {
    showTop({ title: '…' });
    const last = await fromAccount(() => cloud.lastCourse(COURSES.map(c => c.id)), () => { alone = true; });
    if (remembered) return; // mientras tanto eligió idioma
    course = COURSES.find(c => c.id === last) ?? course;
  }
  openCourse(course);
}
start();
