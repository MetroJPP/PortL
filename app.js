import { emptyProgress, learnedCount, makeOptions, nextWord, record } from './quiz.js';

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

const AUTO_KEY = 'portl:audio-inicio';
const canSpeak = 'speechSynthesis' in window;
let autoPlay = true;
try { autoPlay = localStorage.getItem(AUTO_KEY) !== 'no'; } catch { /* ídem */ }

let course = COURSES[0];
try { course = COURSES.find(c => c.id === localStorage.getItem(COURSE_KEY)) ?? course; } catch { /* ídem */ }
let words = [];
let progress = emptyProgress();
let current = null;
let answered = false;
let waveX = 0;
let nextTimer = 0;

function showScore() {
  $('score').innerHTML = `${learnedCount(words, progress)} de ${words.length}<span> aprendidas</span>`;
}

function ask() {
  current = nextWord(words, progress, current?.word);
  answered = false;
  $('word').textContent = current.word;
  $('word').style.setProperty('--letters', Math.max(current.word.length, 3));
  $('feedback').textContent = '¿Qué significa?';
  $('next').hidden = true;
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
  progress = record(progress, current.word, right);
  save();
  showScore();
  for (const b of $('options').children) {
    b.setAttribute('aria-disabled', 'true');
    if (b.dataset.answer === current.answer) mark(b, 'right', 'Correcta');
  }
  if (right) {
    $('feedback').textContent = '¡Muy bien!';
    waveX -= 120;
    $('wave').style.backgroundPositionX = `${waveX}px`;
    nextTimer = setTimeout(ask, 900);
  } else {
    mark(button, 'wrong', 'Tu respuesta');
    $('feedback').textContent = `${current.word} significa ${current.answer}. Volverá pronto.`;
    $('next').hidden = false;
    $('next').focus({ preventScroll: true });
  }
}

$('next').addEventListener('click', ask);

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^[1-4]$/.test(e.key)) $('options').children[e.key - 1]?.click();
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
  $('sound').hidden = false;
  $('auto').setAttribute('aria-checked', autoPlay);
  $('listen').addEventListener('click', () => current && say(current.word));
  $('auto').addEventListener('click', () => {
    autoPlay = !autoPlay;
    $('auto').setAttribute('aria-checked', autoPlay);
    try { localStorage.setItem(AUTO_KEY, autoPlay ? 'si' : 'no'); } catch { /* ídem */ }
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
}

async function openCourse(chosen) {
  clearTimeout(nextTimer);
  course = chosen;
  current = null;
  $('course').value = course.id;
  $('word').lang = course.voice;
  $('word').textContent = '…';
  $('score').textContent = '';
  $('options').replaceChildren();
  $('next').hidden = true;
  $('feedback').textContent = 'Cargando palabras…';
  try {
    const response = await fetch(`data/${chosen.id}.json`);
    if (!response.ok) throw new Error(response.status);
    const loaded = await response.json();
    if (course !== chosen) return; // se cambió de idioma mientras cargaba
    words = loaded;
    progress = load();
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
