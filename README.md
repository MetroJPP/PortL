# PortL

Juego para aprender vocabulario. Aparece una palabra en portugués de Brasil o en francés y hay que elegir su traducción al español entre 4 opciones.

- 1000 palabras de alta frecuencia por idioma, de la más usada a la menos usada.
- Las falladas vuelven a los pocos turnos. Dos aciertos seguidos cuentan como aprendida, y más adelante se repasa.
- Cada palabra suena sola al aparecer. En «Sonido» se apagan por separado el audio y los efectos.
- Rondas de 10 aciertos, racha y opción de anular un fallo.
- El progreso se guarda solo, separado por idioma: en la cuenta de quien juega dentro de claude.ai (`cloud.js`) y siempre en el navegador. Si se juega en dos dispositivos, los avances se suman.

## Usarlo

Es una web estática, sin instalación: `npm start` y abrir http://localhost:8000. Pruebas: `npm test`.

## Las palabras

`data/pt-es.txt` y `data/fr-es.txt` son las listas que se editan a mano. Para regenerar los `.json`:

    node tools/build-words.mjs pt-es pt_br_50k.txt
    node tools/build-words.mjs fr-es fr_50k.txt

Para añadir otro idioma: crea su `data/<curso>.txt`, genera el `.json` y añade una línea a `COURSES` en `app.js`.

El orden viene de [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (`content/2018/`, subtítulos de OpenSubtitles), con licencia CC BY-SA 4.0. Las traducciones se escribieron para este proyecto. Se dejaron fuera los nombres propios, las palabrotas y las palabras que se escriben igual en español (como «casa»), salvo por los acentos.
