import { emptyProgress, learnedCount, makeOptions, nextWord, record } from './quiz.js';

// Para añadir otro idioma: su archivo en data/ y sus datos aquí.
const COURSE = { id: 'pt-es', voice: 'pt-BR' };
const KEY = `portl:${COURSE.id}`;
const $ = id => document.getElementById(id);

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.words && Number.isInteger(saved.turn)) return saved;
  } catch { /* sin almacenamiento: se juega igual, sin guardar */ }
  return emptyProgress();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* ídem */ }
}

const AUTO_KEY = 'portl:audio-inicio';
const canSpeak = 'speechSynthesis' in window;
let autoPlay = true;
try { autoPlay = localStorage.getItem(AUTO_KEY) !== 'no'; } catch { /* ídem */ }

let words = [];
let progress = load();
let current = null;
let answered = false;
let waveX = 0;

function showScore() {
  $('score').textContent = `${learnedCount(words, progress)} de ${words.length} aprendidas`;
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
    setTimeout(ask, 900);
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
  speech.lang = COURSE.voice;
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

try {
  const response = await fetch(`data/${COURSE.id}.json`);
  if (!response.ok) throw new Error(response.status);
  words = await response.json();
  showScore();
  ask();
} catch {
  $('feedback').textContent = 'No se pudieron cargar las palabras. Revisa tu conexión y recarga la página.';
}
