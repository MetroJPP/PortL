# PortL

Juego para aprender vocabulario. Aparece una palabra en portugués de Brasil y hay que elegir su traducción al español entre 4 opciones.

- 1000 palabras de alta frecuencia, de la más usada a la menos usada.
- Las falladas vuelven a los pocos turnos. Dos aciertos seguidos cuentan como aprendida, y más adelante se repasa.
- Cada palabra suena sola al aparecer; se puede apagar con «Audio al inicio».
- El progreso se guarda en el navegador.

## Usarlo

Es una web estática, sin instalación: `npm start` y abrir http://localhost:8000. Pruebas: `npm test`.

## Las palabras

`data/pt-es.txt` es la lista que se edita a mano. Para regenerar `data/pt-es.json`:

    node tools/build-words.mjs pt_br_50k.txt

El orden viene de [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (`content/2018/pt_br/pt_br_50k.txt`, subtítulos de OpenSubtitles), con licencia CC BY-SA 4.0. Las traducciones se escribieron para este proyecto. Se dejaron fuera los nombres propios, las palabrotas y las palabras que se escriben igual en español (como «casa»), salvo por los acentos.
