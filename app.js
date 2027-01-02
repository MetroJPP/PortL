import { animate, celebrate, sounds, vibrate } from './effects.js';
import { createCloud } from './cloud.js';
import { LEARNED, emptyProgress, learnedCount, makeOptions, mergeSaves, nextWord, record } from './quiz.js';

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

let course = COURSES[0];
try { course = COURSES.find(c => c.id === localStorage.getItem(COURSE_KEY)) ?? course; } catch { /* ídem */ }
let words = [];
let progress = emptyProgress();
let round = { done: 0, streak: 0, at: 0 };
let beforeMiss = null; // para poder anular un fallo
let current = null;
let answered = false;
let waveX = 0;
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
  onRemote(id, remote) {
    if (id !== course.id || !words.length) return;
    const merged = mergeSaves({ ...progress, round }, remote);
    progress = { turn: merged.turn, words: merged.words };
    if (!answered) round = { ...merged.round, done: merged.round.done % ROUND };
    save();
    saveRound();
    showScore();
  },
});
const toCloud = () => cloud.save(course.id, { ...progress, round });

function showScore() {
  $('score').textContent = `${learnedCount(words, progress)} de ${words.length} aprendidas`;
  $('streak').textContent = round.streak > 1 ? `Racha de ${round.streak}` : '';
  $('round').setAttribute('aria-valuenow', round.done);
  [...$('round').children].forEach((stone, i) => stone.classList.toggle('done', i < round.done));
}

function ask() {
  if (round.done >= ROUND) { round = { ...round, done: 0, at: Date.now() }; saveRound(); showScore(); }
  current = nextWord(words, progress, current?.word);
  answered = false;
  beforeMiss = null;
  $('word').textContent = current.word;
  $('word').style.setProperty('--letters', Math.max(current.word.length, 3));
  animate($('word'), [{ transform: 'translateY(28px) scale(.9)' }, { transform: 'none' }], 600);
  $('feedback').textContent = '¿Qué significa?';
  $('after').hidden = true;
  $('saved').hidden = false;
  $('options').replaceChildren(...makeOptions(words, current).map(text => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.dataset.answer = text;
    button.addEventListener('click', () => answer(button));
    return button;
  }));
  if (autoPlay) say(current.word);
}

function mark(button, className, label) {
  button.classList.add(className);
  const note = document.createElement('span');
  note.textContent = label;
  button.append(note);
}

function answer(button) {
  if (answered) return;
  answered = true;
  const right = button.dataset.answer === current.answer;
  const before = { entry: progress.words[current.word], round };
  progress = record(progress, current.word, right);
  round = right
    ? { done: round.done + 1, streak: round.streak + 1, at: Date.now() }
    : { ...round, streak: 0, at: Date.now() };
  save();
  saveRound();
  showScore();
  for (const b of $('options').children) {
    b.setAttribute('aria-disabled', 'true');
    if (b.dataset.answer === current.answer) mark(b, 'right', 'Correcta');
  }
  if (right) {
    toCloud();
    celebrateRight(button);
  } else {
    beforeMiss = before; // el fallo se sube al seguir, por si se anula
    mark(button, 'wrong', 'Tu respuesta');
    $('feedback').textContent = `Casi. Significa «${current.answer}».`;
    animate(button, [{ transform: 'translateX(-14px)' }, { transform: 'none' }], 500);
    if (effects) { sounds.wrong(); vibrate([30, 60, 30]); }
    $('after').hidden = false;
    $('saved').hidden = true;
    $('next').focus({ preventScroll: true });
  }
}

function celebrateRight(button) {
  const roundDone = round.done >= ROUND;
  const justLearned = progress.words[current.word][0] === LEARNED;
  $('feedback').textContent = roundDone ? '¡Ronda completa!' : justLearned ? '¡Palabra aprendida!' : '¡Muy bien!';
  animate(button, [{ transform: 'scale(.94)' }, { transform: 'none' }], 600);
  animate($('round').children[round.done - 1], [{ transform: 'scaleY(2.6)' }, { transform: 'none' }], 700);
  waveX -= 120;
  $('wave').style.backgroundPositionX = `${waveX}px`;
  if (roundDone) celebrate($('wave'));
  if (effects) {
    if (roundDone) sounds.round(); else sounds.right(round.streak);
    vibrate(roundDone ? [20, 50, 20, 50, 40] : 15);
  }
  nextTimer = setTimeout(ask, roundDone ? 1700 : 900);
}

$('round').append(...Array.from({ length: ROUND }, () => document.createElement('i')));

$('next').addEventListener('click', () => { if (effects) sounds.tap(); toCloud(); ask(); });

$('undo').addEventListener('click', () => {
  if (!beforeMiss) return;
  const entries = { ...progress.words };
  if (beforeMiss.entry) entries[current.word] = beforeMiss.entry;
  else delete entries[current.word];
  progress = { turn: progress.turn - 1, words: entries };
  round = beforeMiss.round;
  save();
  saveRound();
  showScore();
  if (effects) sounds.tap();
  ask();
  $('feedback').textContent = 'Fallo anulado. ¿Y esta?';
});

addEventListener('keydown', e => {
  if (e.key === 'Escape') toggleSound(false);
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches('select')) return;
  if (/^[1-4]$/.test(e.key)) $('options').children[e.key - 1]?.click();
});

// Sin esto, el iPhone no muestra el hundido de los botones al tocarlos.
document.addEventListener('touchstart', () => {}, { passive: true });

function toggleSound(open) {
  $('sound-panel').hidden = !open;
  $('sound').setAttribute('aria-expanded', open);
}
$('sound').addEventListener('click', () => toggleSound($('sound-panel').hidden));
document.addEventListener('click', e => { if (!e.target.closest('.sound')) toggleSound(false); });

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
  $('listen').hidden = false;
  $('auto').setAttribute('aria-checked', autoPlay);
  $('listen').addEventListener('click', () => current && say(current.word));
  $('auto').addEventListener('click', () => {
    autoPlay = !autoPlay;
    setSwitch('auto', 'portl:audio-inicio', autoPlay);
    if (autoPlay && current) say(current.word);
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
  course = chosen;
  current = null;
  $('course').value = course.id;
  $('word').lang = course.voice;
  $('word').textContent = '…';
  $('score').textContent = $('streak').textContent = '';
  $('options').replaceChildren();
  $('after').hidden = true;
  $('feedback').textContent = 'Cargando palabras…';
  try {
    const response = await fetch(`data/${chosen.id}.json`);
    if (!response.ok) throw new Error(response.status);
    const loaded = await response.json();
    if (course !== chosen) return; // se cambió de idioma mientras cargaba
    words = loaded;
    progress = load();
    round = loadRound();
    cloud.open(course.id, { ...progress, round });
    showScore();
    ask();
  } catch {
    if (course !== chosen) return;
    $('feedback').textContent = 'No se pudieron cargar las palabras. Revisa tu conexión y recarga la página.';
  }
}

$('course').append(...COURSES.map(c => new Option(c.name, c.id)));
$('course').addEventListener('change', () => {
  const chosen = COURSES.find(c => c.id === $('course').value);
  try { localStorage.setItem(COURSE_KEY, chosen.id); } catch { /* ídem */ }
  openCourse(chosen);
});
openCourse(course);
