// Sonidos, vibración y movimiento. Todo es adorno: si algo no está disponible, el juego sigue igual.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const spring = () => getComputedStyle(document.documentElement).getPropertyValue('--spring').trim() || 'ease-out';

export function animate(element, frames, duration = 500) {
  if (calm.matches) return;
  try { element.animate(frames, { duration, easing: spring() }); } catch { /* navegador antiguo */ }
}

// Notas tipo marimba hechas en el momento, sin archivos de audio.
let audio = null;
function note(frequency, delay = 0, volume = 0.16, length = 0.35) {
  const start = audio.currentTime + delay;
  for (const [multiple, level] of [[1, 1], [4, 0.18]]) {
    const wave = audio.createOscillator();
    const gain = audio.createGain();
    wave.frequency.value = frequency * multiple;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume * level, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length / Math.sqrt(multiple));
    wave.connect(gain).connect(audio.destination);
    wave.start(start);
    wave.stop(start + length);
  }
}
function play(notes) {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume();
    for (const n of notes) note(...n);
  } catch { /* sin audio */ }
}

const SCALE = [523, 587, 659, 784, 880, 1047]; // sube con la racha
export const sounds = {
  right(streak) {
    const base = SCALE[Math.min(streak - 1, SCALE.length - 1)];
    play([[base], [base * 1.5, 0.08]]);
  },
  wrong() { play([[220, 0, 0.14, 0.3], [185, 0.1, 0.12, 0.35]]); },
  round() { play([[523], [659, 0.09], [784, 0.18], [1047, 0.27, 0.18, 0.7]]); },
  tap() { play([[440, 0, 0.07, 0.12]]); },
};

// Android la admite; Safari en iPhone no tiene vibración para páginas web.
export function vibrate(pattern) {
  try { navigator.vibrate?.(pattern); } catch { /* ídem */ }
}

// Piedritas de la calçada que saltan desde la ola.
export function celebrate(origin) {
  if (calm.matches) return;
  const box = origin.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'stones';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  for (let i = 0; i < 28; i++) {
    const stone = document.createElement('i');
    stone.style.left = `${box.left + box.width * (i + Math.random()) / 28}px`;
    stone.style.top = `${box.top + box.height / 2}px`;
    layer.append(stone);
    const x = (Math.random() - 0.5) * 160;
    const up = 120 + Math.random() * 180;
    const turn = (Math.random() - 0.5) * 720;
    stone.animate([
      { transform: 'none', opacity: 1, easing: 'cubic-bezier(.2,.7,.4,1)' },
      { transform: `translate(${x * 0.6}px, ${-up}px) rotate(${turn * 0.5}deg)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(.6,0,.9,.5)' },
      { transform: `translate(${x}px, ${up * 0.9}px) rotate(${turn}deg)`, opacity: 0 },
    ], { duration: 1300, fill: 'forwards' });
  }
  setTimeout(() => layer.remove(), 1400);
}
