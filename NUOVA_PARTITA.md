# Checklist: nuova partita

Da seguire quando arriva un nuovo video. Il sistema si riusa tutto; ogni partita
va riprocessata. Tempi misurati sul demo (set da 26 minuti, 41 scambi, 2 core
senza GPU): circa mezz'ora di calcolo più i due passi manuali a click.

## 0. Il video

- [ ] Camera **fissa** per tutto il set, tutto il campo inquadrato, rete e
      tabellone visibili se possibile. Se la camera si muove, fermarsi: la
      calibrazione vale per una posizione sola.
- [ ] Posizione: l'angolo alto in diagonale, come nel demo, è il compromesso
      migliore. Di fianco pura, a metà campo, la geometria regge in teoria
      (la calibrazione è generale) ma in pratica peggiorano profondità della
      palla, occlusioni tra giocatrici e riconoscimento del lancio di
      battuta da sinistra: mai provata, da collaudare prima di fidarsi.
- [ ] Risoluzione **1280×720**. Se è diversa ma 16:9, ridimensionare prima:
      `ffmpeg -i partita.mp4 -vf scale=1280:720 partita720.mp4`
      (se non è 16:9 quel comando deforma l'immagine: prima ritagliare o
      aggiungere bande, non schiacciare).
- [ ] Audio non serve: i contatti si datano dai cambi di traiettoria.
- [ ] Annotare: secondo in cui inizia il set nel file, chi batte per primo,
      colori delle maglie, altezza rete se diversa da 2,24 m.

## 1. Cartella della partita

```bash
cp -r partite/demo partite/NOME
cd partite/NOME
rm rallies.csv   # è quello del demo: va rifatto al passo 4
```

- [ ] In `config.json` aggiornare: `title`, `video` (percorso del file),
      `video_offset` (secondi da sottrarre: tempo nel file = tempo partita −
      offset; 0 se il file parte dall'inizio), `start`/`end` (intervallo da
      analizzare, in secondi partita), `first_server` (`R` o `B`),
      `teams` (nomi e colori; `R` è la squadra a sinistra nell'immagine,
      `B` quella a destra), `source_note`.
- [ ] `out`: nel demo è `../../docs`, cioè la pagina pubblicata. Per una
      partita nuova cambiarlo (per esempio `../../docs-NOME`), altrimenti
      i passi 6–7 sovrascrivono `data.json` e video del demo.
      `video_parts`/`video_kbps` si possono lasciare come nel demo.
- [ ] `exclude_zones`: zone a terra dove stanno allenatore/arbitri, da
      escludere dal rilevamento giocatrici. Quelle del demo valgono solo per
      quella palestra: rivederle sul nuovo fotogramma.
- [ ] `detector_tiles`: se la camera è in una posizione simile, lasciare;
      altrimenti togliere la chiave e lasciare che `det.py` li calcoli.
- [ ] Dipendenze: `ffmpeg`, Python 3.10+, `pip install -r ../../requirements.txt`,
      modello YOLOX in `../../modelli/` (vedi `../../modelli/README.md`).

## 2. Calibrazione (passo 0)

- [ ] Se palestra e posizione camera sono **identiche** al demo, riusare
      `calib.json` e saltare al passo 3.
- [ ] Altrimenti aprire `tools/calibra.html` (dalla root del repo),
      caricare un fotogramma con le righe libere, cliccare almeno 4 punti
      a terra e 6 in tutto (i punti sulla rete fissano la focale; 8+
      stimano anche la deformazione).
- [ ] Altezza rete diversa da 2,24 m: si imposta come `net_height` in
      `calib.json`, non in `config.json`.
- [ ] Controllo: il campo ridisegnato sopra l'immagine deve combaciare con
      le righe vere. Salvare `calib.json` nella cartella della partita.
- [ ] Le righe del basket si possono usare solo se il campo da basket è FIBA
      e condivide il centro con quello da volley, come nel demo.

## 3. Pipeline automatica, prima metà

Dalla cartella della partita (`P=../../pipeline`):

```bash
python $P/01_sfondo.py      # sfondo senza giocatrici -> work/bgmed.png
python $P/02_palla.py       # candidati palla, ~11 min sul demo
python $P/03_voli.py        # voli coerenti con la fisica -> work/flights.pkl
python $P/04_candidati.py   # proposte scambi -> work/candidati.csv + strisce jpg
```

- [ ] Controllo rapido: `work/bgmed.png` deve essere la palestra vuota;
      il numero di voli e candidati deve essere dell'ordine degli scambi
      attesi (demo: 41 scambi, candidati poche decine). Se i candidati sono
      quasi zero o centinaia, le soglie palla di `02_palla.py`, tarate sulla
      palestra del demo, vanno ritoccate per il nuovo sfondo.

## 4. Scambi a click (passo 4b, manuale)

- [ ] Aprire `tools/scambi.html` (dalla root del repo), caricare video e
      `config.json` della nuova partita.
- [ ] Caricare `work/candidati.csv`: per ogni candidato, guardare
      l'anteprima, correggere inizio/fine se serve, scegliere chi ha vinto
      il punto, accettare o scartare (gruppi senza T né X sono spesso palle
      restituite al battitore).
- [ ] Aggiungere a mano gli scambi che i candidati hanno perso; usare
      “Scambio non ricostruibile” per quelli esistenti ma non tracciabili.
- [ ] Controllo: nessun avviso di sovrapposizione o salto di punteggio;
      punteggio finale uguale a quello del tabellone; chi vince il punto
      batte lo scambio dopo.
- [ ] Scaricare `rallies.csv` nella cartella della partita.

## 5. Pipeline automatica, seconda metà

```bash
python $P/05_giocatrici.py  # rilevamento giocatrici, ~18 min sul demo
python $P/06_esporta.py     # contatti e ricostruzione -> out/data.json, ~3 min
python $P/07_video.py       # video degli scambi -> out/rallies*.mp4
```

- [ ] Attenzione alla regola dei colori: la squadra di una giocatrice vicino
      a rete si decide “rosso contro non-rosso” (`pipeline/ptrack.py`). Se
      nessuna squadra è in rosso, va ritoccata prima del passo 5.
- [ ] Controllo qualità in `data.json`: palla osservata/stimata/persa per
      scambio. Demo: 54% / 28% / 18% in media. Molto peggio = soglie o
      calibrazione da rivedere, non dati da pubblicare così.

## 6. Pagina 3D e verifica

- [ ] Copiare `docs/index.html` e `docs/app.js` nella cartella `out`,
      accanto a `data.json` e ai `rallies*.mp4`.
- [ ] Servire in locale: `python -m http.server` nella cartella `out`.
- [ ] Verificare a occhio, non solo dai numeri: qualche scambio in vista
      libera e “camera reale”, affiancato al video originale; giocatrici sui
      piedi giusti, palla che segue i tocchi, punteggio e vincitori giusti.
- [ ] Controllo puntuale, dalla cartella della partita:
      `python ../../pipeline/controlla.py 4 4.0,9.0` disegna lo scambio 4
      sopra i fotogrammi veri e salva `work/controllo_4.jpg`.
- [ ] Ricordare: la vista “palestra reale” è modellata sulla palestra del
      demo. In un'altra palestra il 3D mostra comunque quella, finché non
      viene rimodellata.

## 7. Pubblicazione (solo se serve)

- [ ] Video in `docs/` come file normali, **mai Git LFS**: GitHub Pages
      serve il puntatore LFS al posto del video.
- [ ] Le persone nel video sono riconoscibili: pubblicare solo con il
      consenso di chi ne ha diritto.
- [ ] Licenza del repository ancora da scegliere prima di pubblicare.
