// Guarda el avance de cada idioma en la cuenta de quien juega (base de datos del artifact).
// Fuera de claude.ai no existe esa cuenta y el avance se queda en el navegador.
import { cleanSave, mergeSaves, sameSave } from './quiz.js';

const SETTINGS = 'ajustes'; // documento con el último idioma abierto
const PAUSE = 800; // junta respuestas seguidas en una sola escritura
const RETRY = [5000, 15000, 30000, 60000];
const TEMPORARY = new Set(['unavailable', 'resource_exhausted']);

// onStatus('guardando' | 'cuenta' | 'sin-conexion' | 'dispositivo'), onRemote(idioma, avance)
export function createCloud({ onStatus, onRemote }) {
  const channels = new Map(); // uno por idioma
  let active = null;
  let base = null; // colección privada de esta persona
  let off = false; // esta vista no puede guardar en la cuenta

  const report = ch => {
    if (ch !== active) return;
    if (off) onStatus('dispositivo');
    else if (ch.trouble) onStatus('sin-conexion');
    else onStatus(ch.ready && !ch.dirty ? 'cuenta' : 'guardando');
  };
  const giveUp = () => {
    off = true;
    for (const ch of channels.values()) ch.settle();
    if (active) report(active);
  };

  function listen(ch) {
    if (!base || ch.listening || off) return;
    ch.listening = true;
    const slow = setTimeout(() => { ch.trouble = true; report(ch); }, 10000);
    base.doc(ch.id).onSnapshot(snap => {
      // Solo cuenta lo que confirma el servidor; una copia vieja no debe pisar nada.
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
      clearTimeout(slow);
      ch.ready = true;
      ch.trouble = false;
      ch.remote = snap.exists ? cleanSave(snap.data()) : null;
      if (ch.blind && ch.remote) {
        // Se jugó sin ver la cuenta: lo que ya estaba en ella no se pisa con esas respuestas.
        ch.local = { ...ch.local, words: { ...ch.local.words, ...ch.remote.words } };
        onRemote(ch.id, ch.local, true);
      }
      ch.blind = false;
      const merged = mergeSaves(ch.remote, ch.local);
      if (!sameSave(merged, ch.local)) { ch.local = merged; onRemote(ch.id, merged); }
      ch.dirty = hasContent(merged) && !sameSave(merged, ch.remote);
      if (ch.dirty) schedule(ch);
      report(ch);
      ch.settle();
    }, error => {
      clearTimeout(slow);
      ch.listening = false;
      if (!TEMPORARY.has(error?.code)) return giveUp();
      ch.trouble = true;
      report(ch);
      setTimeout(() => listen(ch), 30000);
    });
  }

  const hasContent = save => Object.keys(save.words).length > 0;

  function schedule(ch, wait = PAUSE) {
    clearTimeout(ch.timer);
    ch.timer = setTimeout(() => write(ch), wait);
  }

  async function write(ch) {
    clearTimeout(ch.timer);
    if (off || ch.writing || !ch.ready || !ch.dirty) return;
    ch.writing = true;
    ch.dirty = false;
    const body = mergeSaves(ch.remote, ch.local);
    try {
      await base.doc(ch.id).set(body);
      ch.remote = body;
      ch.trouble = false;
      ch.failures = 0;
    } catch (error) {
      ch.dirty = true;
      if (!TEMPORARY.has(error?.code)) { ch.writing = false; return giveUp(); }
      ch.trouble = true;
      schedule(ch, RETRY[Math.min(ch.failures++, RETRY.length - 1)]);
    }
    ch.writing = false;
    if (ch.dirty && !ch.trouble) schedule(ch);
    report(ch);
  }

  const connected = (async () => {
    try {
      const [db, user] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]);
      const id = await user?.id();
      if (!db || !id) return giveUp();
      base = db.collection(`data/users/${id}`);
      for (const ch of channels.values()) listen(ch);
    } catch { giveUp(); }
  })();

  // Al salir de la app se escribe ya, sin esperar la pausa.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) for (const ch of channels.values()) write(ch);
  });

  return {
    // Último idioma abierto según la cuenta, o el que tenga el avance más reciente.
    // null si la cuenta está vacía. Si no se puede leer, falla.
    async lastCourse(ids) {
      await connected;
      if (!base) throw new Error('sin cuenta');
      const snaps = await Promise.all([SETTINGS, ...ids].map(id => base.doc(id).get()));
      if (snaps.some(s => !s.exists && s.metadata?.fromCache)) throw new Error('sin conexión');
      const [settings, ...saves] = snaps.map(s => (s.exists ? s.data() : null));
      if (ids.includes(settings?.course)) return settings.course;
      const times = saves.map(s => (s ? cleanSave(s).round.at + 1 : 0));
      return Math.max(...times) ? ids[times.indexOf(Math.max(...times))] : null;
    },
    async rememberCourse(course) {
      await connected;
      await base?.doc(SETTINGS).set({ course }).catch(() => {});
    },
    // Espera a saber qué hay en la cuenta. Falla si no se puede leer.
    async checked(id) {
      const ch = channels.get(id);
      await ch.settled;
      if (!ch.ready) throw new Error('sin cuenta');
    },
    playBlind(id) { const ch = channels.get(id); if (!ch.ready) ch.blind = true; },
    open(id, local) {
      if (!channels.has(id)) {
        const ch = { id, remote: null, failures: 0 };
        ch.settled = new Promise(done => { ch.settle = done; });
        channels.set(id, ch);
        if (off) ch.settle();
      }
      active = channels.get(id);
      active.local = mergeSaves(active.local, local);
      if (!sameSave(active.local, local)) onRemote(id, active.local);
      active.dirty = active.ready ? !sameSave(mergeSaves(active.remote, active.local), active.remote) && hasContent(active.local) : false;
      if (active.dirty) schedule(active);
      listen(active);
      report(active);
    },
    save(id, local) {
      const ch = channels.get(id);
      if (!ch) return;
      ch.local = local;
      ch.dirty = true;
      if (!ch.writing && !ch.trouble) schedule(ch);
      report(ch);
    },
  };
}
