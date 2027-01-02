# PortL

Para aprender portugués de Brasil o francés desde el español. Se abre y se aprende: la app decide qué toca, sin menús ni categorías.

- 1000 palabras frecuentes por idioma, cada una con una frase de ejemplo y su traducción. Los temas (familia, comida, viajes…) van mezclados entre las más usadas.
- Cada palabra se pide de forma distinta según avanza: reconocerla, entenderla de oído y escribirla.
- Como máximo 16 palabras en desarrollo a la vez. Con el cupo lleno no entran nuevas, y cada una que se aprende deja sitio a otra.
- Cuenta como aprendida con tres aciertos seguidos: reconocerla, entenderla de oído y escribirla. Después se repasa a los 1, 3, 7, 16, 35 y 90 días. Si se falla, vuelve a desarrollo.
- «Ajustes > Reiniciar desarrollo» vuelve nuevas las palabras en desarrollo del idioma actual, sin tocar las aprendidas.
- Cada cierto tiempo se arma una oración a partir de su traducción, solo con palabras ya aprendidas. Las que se escriben igual en español («está», «la») y las contracciones francesas («j'») salen ya puestas.
- 12 mini lecciones de gramática por idioma, que aparecen solas y también se repasan.
- Todo suena. En «Ajustes» se apagan por separado el audio (y los ejercicios de oído) y los efectos.
- Rondas de 10 aciertos, racha y opción de anular un fallo.
- El progreso se guarda solo, separado por idioma: en la cuenta de quien juega dentro de claude.ai (`cloud.js`) y siempre en el navegador. Si se juega en dos dispositivos, los avances se suman. Con el navegador vacío, la app espera a la cuenta antes de empezar y abre el último idioma usado.

## Aspecto

Azulejo: azul cobalto en portugués y berenjena en francés (`azulejo-pt.svg`, `azulejo-fr.svg`; colores al principio de `style.css`, por `data-course`). Cada acierto pinta uno de los diez azulejos de la ronda.

## Usarlo

Es una web estática, sin instalación: `npm start` y abrir http://localhost:8000. Pruebas: `npm test`.

## Las palabras

Se editan a mano, por curso: `data/<curso>.txt` (traducciones), `data/<curso>.frases.txt` (frases), `data/<curso>.oraciones.txt` (oraciones para armar), `data/<curso>.lecciones.json` (lecciones, con la respuesta correcta siempre primero) y `data/temas.txt` (temas de todos los idiomas). Para regenerar los otros `.json`:

    node tools/build-words.mjs pt-es pt_br_50k.txt
    node tools/build-words.mjs fr-es fr_50k.txt

Para añadir otro idioma: crea esos archivos, genera el `.json` y añade una línea a `COURSES` en `app.js`.

El orden viene de [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (`content/2018/`, subtítulos de OpenSubtitles), con licencia CC BY-SA 4.0. Las traducciones, frases y lecciones se escribieron para este proyecto. Se dejaron fuera los nombres propios, las palabrotas y las palabras que se escriben igual en español (como «casa»), salvo por los acentos.
