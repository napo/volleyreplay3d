// Italian translations for Rallies/Numbers/Replay strings, keyed by
// the English source string (see core/i18n.ts). Also covers the known
// English strings those screens receive from core/platform helpers and
// pass through t(): validateRallies warning details, qualityBadges
// labels, camera names and clip-export support/error messages.
export const IT_REST: Record<string, string> = {
  // Rallies
  Rallies: 'Scambi',
  Video: 'Video',
  'video offset (s)': 'offset video (s)',
  'video_offset in config.json: match time = file time + offset':
    'video_offset in config.json: tempo partita = tempo file + offset',
  'from the Projects screen is loading.': 'dalla schermata Progetti si sta caricando.',
  'Load the match video.': 'Carica il video della partita.',
  'If the file is a cut that starts later, also load config.json (or type the offset): saved times are match times, as in rallies.csv. Mark with':
    'Se il file è un taglio che inizia più avanti, carica anche config.json (oppure scrivi l’offset): i tempi salvati sono tempi partita, come in rallies.csv. Segna con',
  'the rally start (first ball flight, serve toss included) and':
    'l’inizio dello scambio (primo volo della palla, lancio della battuta incluso) e con',
  'the end (last flight), pick who won the point, then':
    'la fine (ultimo volo), scegli chi ha vinto il punto, poi',
  'adds the row.': 'aggiunge la riga.',
  'Green: marked rallies. Orange: candidates. Click to seek.':
    'Verde: scambi segnati. Arancione: candidati. Clic per spostarsi nel video.',
  Play: 'Play',
  Pause: 'Pausa',
  'Step {delta}': 'Sposta di {delta}',
  Seek: 'Posizione nel video',
  '{match} match · {file} file': '{match} partita · {file} file',
  speed: 'velocità',
  'Current rally': 'Scambio corrente',
  Start: 'Inizio',
  start: 'inizio',
  End: 'Fine',
  end: 'fine',
  Preview: 'Anteprima',
  'Point to': 'Punto a',
  Red: 'Rosse',
  Blue: 'Blu',
  'score after': 'punteggio dopo',
  note: 'nota',
  optional: 'facoltativa',
  'Save rally': 'Salva scambio',
  'Add rally': 'Aggiungi scambio',
  'Non-reconstructible rally': 'Scambio non ricostruibile',
  Clear: 'Cancella',
  'R is the team on the left of the image, B on the right. “Non-reconstructible” adds a row without times: the rally exists but the ball is not tracked.':
    'R è la squadra a sinistra nell’immagine, B a destra. “Non ricostruibile” aggiunge una riga senza tempi: lo scambio esiste ma la palla non viene tracciata.',
  'Candidates from 04_candidati.py': 'Candidati da 04_candidati.py',
  'No candidates loaded. Letters say which flights were found: T serve toss, X long flight over the net, x short pass, b/r flight in the right/left court. A group without T or X is often a ball returned to the server.':
    'Nessun candidato caricato. Le lettere dicono quali voli sono stati trovati: T lancio della battuta, X volo lungo sopra la rete, x passaggio corto, b/r volo nel campo destro/sinistro. Un gruppo senza T o X è spesso una palla restituita a chi batte.',
  'Discard candidate': 'Scarta candidato',
  discard: 'scarta',
  'Marked rallies': 'Scambi segnati',
  'existing rallies.csv': 'rallies.csv esistente',
  'start–end': 'inizio–fine',
  point: 'punto',
  score: 'punteggio',
  'non-reconstructible': 'non ricostruibile',
  'Delete row': 'Elimina riga',
  'Download rallies.csv': 'Scarica rallies.csv',
  Copy: 'Copia',
  'Clear rallies and candidates?': 'Cancellare scambi e candidati?',
  'Clear all': 'Cancella tutto',
  'Work autosaves in this browser. Put the downloaded file in the match folder, then run 05_giocatrici.py.':
    'Il lavoro si salva automaticamente in questo browser. Metti il file scaricato nella cartella della partita, poi esegui 05_giocatrici.py.',
  'Replace the marked rallies with the ones in the file?':
    'Sostituire gli scambi segnati con quelli nel file?',
  // validateRallies warnings, re-rendered as templates in Rallies.tsx
  'Rally {n}: {detail}': 'Scambio {n}: {detail}',
  'Rally {n}: score {score} is not previous + 1 for {winner}.':
    'Scambio {n}: il punteggio {score} non è il precedente + 1 per {winner}.',
  'end is not after start.': 'la fine non è dopo l’inizio.',
  'longer than 90 s, check the marks.': 'più lungo di 90 s, controlla i segni.',
  'overlaps the previous rally.': 'si sovrappone allo scambio precedente.',
  'no winner.': 'manca chi ha vinto il punto.',
  'score is not in R-B format.': 'il punteggio non è nel formato R-B.',

  // Numbers
  'Jersey numbers': 'Numeri di maglia',
  'Automatic number recognition is not reliable at this resolution: confirm each number once per player here. Load':
    'Il riconoscimento automatico dei numeri non è affidabile a questa risoluzione: conferma qui ogni numero una volta per giocatrice. Carica',
  'and the': 'e i',
  'rally videos': 'video degli scambi',
  '(rallies1.mp4, rallies2.mp4…), pick a rally and generate the best crops per label. Type the number (and a name if you like): an identity is born. In later rallies the app suggests the most similar identity by hair, jersey and leg colours: check the crops and confirm. Finally download':
    '(rallies1.mp4, rallies2.mp4…), scegli uno scambio e genera i ritagli migliori per ogni etichetta. Scrivi il numero (e un nome, se vuoi): nasce un’identità. Negli scambi successivi l’app suggerisce l’identità più simile per colori di capelli, maglia e gambe: controlla i ritagli e conferma. Alla fine scarica',
  'no number': 'senza numero',
  'Load data.json and calib.json first.': 'Carica prima data.json e calib.json.',
  'Missing the video {name} for this rally.': 'Manca il video {name} per questo scambio.',
  'Generating crops for rally {n}…': 'Generazione dei ritagli per lo scambio {n}…',
  'Crops ready: rally {n}.': 'Ritagli pronti: scambio {n}.',
  '{player} → {identity} (rally {n}).': '{player} → {identity} (scambio {n}).',
  'Confirmed {count} identities in rally {n}.': 'Confermate {count} identità nello scambio {n}.',
  'No suggestions to confirm.': 'Nessun suggerimento da confermare.',
  'data.json loaded: {count} rallies.': 'data.json caricato: {count} scambi.',
  'calib.json loaded.': 'calib.json caricato.',
  'Videos loaded: {names}': 'Video caricati: {names}',
  Rally: 'Scambio',
  'Rally {n} ({score})': 'Scambio {n} ({score})',
  'Generating…': 'Generazione…',
  'Generate crops': 'Genera ritagli',
  'Confirm suggestions': 'Conferma suggerimenti',
  'Download numeri.json': 'Scarica numeri.json',
  import: 'importa',
  'numeri.json imported.': 'numeri.json importato.',
  'Rally {n} of {total} · identities created: {identities} · rallies with assignments: {assignedRallies} · labels assigned here: {labels}':
    'Scambio {n} di {total} · identità create: {identities} · scambi con assegnazioni: {assignedRallies} · etichette assegnate qui: {labels}',
  'No data loaded.': 'Nessun dato caricato.',
  '{player} crop at t={time}s': 'ritaglio di {player} a t={time}s',
  'No crops yet: press “Generate crops”.': 'Nessun ritaglio ancora: premi “Genera ritagli”.',
  'Suggested: {identity} (distance {distance}) — check the crops.':
    'Suggerita: {identity} (distanza {distance}) — controlla i ritagli.',
  '— new identity —': '— nuova identità —',
  'no.': 'n.',
  'name (optional)': 'nome (facoltativo)',
  Confirm: 'Conferma',

  // Replay
  '3D replay': 'Replay 3D',
  'Open browser reconstruction': 'Apri ricostruzione browser',
  'Open the browser reconstruction, or load a data.json. Then press Play: the 3D and the footage run together.':
    'Apri la ricostruzione browser, oppure carica un data.json. Poi premi Play: il 3D e il video scorrono insieme.',
  'Footage: {name} — synced to the 3D (rally window starts at {vt} s in the file).':
    'Video: {name} — sincronizzato con il 3D (la finestra dello scambio inizia a {vt} s nel file).',
  'Browser reconstruction loaded, footage synced from your picked video.':
    'Ricostruzione browser caricata, video sincronizzato dal file scelto.',
  'Browser reconstruction loaded. Pick {name} again to see the footage next to the 3D — the video itself is never stored in the browser.':
    'Ricostruzione browser caricata. Scegli di nuovo {name} per vedere il video accanto al 3D — il video non viene mai salvato nel browser.',
  'your source video': 'il tuo video sorgente',
  'No browser reconstruction saved yet — run Reconstruct (browser) in Processing first.':
    'Nessuna ricostruzione browser salvata ancora — esegui prima Ricostruisci (browser) in Elaborazione.',
  'Pick {name} again': 'Scegli di nuovo {name}',
  'Source video': 'Video sorgente',
  'Nothing loaded yet. If you reconstructed a match in Processing, press “Open browser reconstruction”. The 3D then plays next to your own video file, synchronised — play, pause, scrub and slow motion move both.':
    'Ancora niente di caricato. Se hai ricostruito una partita in Processing, premi “Apri ricostruzione browser”. Il 3D scorrerà accanto al tuo file video, sincronizzato — play, pausa, scorrimento e rallentatore muovono entrambi.',
  'Rally quality': 'Qualità dello scambio',
  'Rally {n}: {before} → {score}': 'Scambio {n}: {before} → {score}',
  // qualityBadges labels from core/replay.ts, passed through t()
  'Ball observed': 'Palla osservata',
  'Ball estimated': 'Palla stimata',
  'Ball lost': 'Palla persa',
  'Players detected': 'Giocatrici rilevate',
  '{players} players · {touches} touches': '{players} giocatrici · {touches} tocchi',
  'Touches in this rally': 'Tocchi in questo scambio',
  '{label} at {time} s ({kind})': '{label} a {time} s ({kind})',
  observed: 'osservato',
  estimated: 'stimato',
  'Rally {n} ({before} → {score})': 'Scambio {n} ({before} → {score})',
  'Split video': 'Video affiancato',
  'Download rally clip': 'Scarica clip dello scambio',
  'Cancel clip': 'Annulla clip',
  'Pick the source video first: the clip is cut from it, in your browser.':
    'Scegli prima il video sorgente: la clip viene tagliata da lì, nel tuo browser.',
  'Clip export is not available here.': 'L’esportazione della clip non è disponibile qui.',
  'Cutting rally {n} clip… this plays in real time ({dur} s), no audio.':
    'Taglio della clip dello scambio {n}… scorre in tempo reale ({dur} s), senza audio.',
  'Cutting rally {n} clip… {pct}% (real time, no audio).':
    'Taglio della clip dello scambio {n}… {pct}% (tempo reale, senza audio).',
  'Clip saved: {name} ({mb} MB).': 'Clip salvata: {name} ({mb} MB).',
  // clipSupport reasons and cutRallyClip errors from platform/clip.ts,
  // passed through t() at display; unknown errors fall back to English.
  'This browser has no MediaRecorder, so rally clips cannot be cut here. The synced replay still works.':
    'Questo browser non ha MediaRecorder, quindi qui le clip degli scambi non si possono tagliare. Il replay sincronizzato funziona comunque.',
  'This browser cannot record WebM or MP4 video, so rally clips cannot be cut here. The synced replay still works.':
    'Questo browser non può registrare video WebM o MP4, quindi qui le clip degli scambi non si possono tagliare. Il replay sincronizzato funziona comunque.',
  'The browser could not seek in this video.':
    'Il browser non è riuscito a spostarsi in questo video.',
  'Empty rally window: nothing to cut.': 'Finestra dello scambio vuota: niente da tagliare.',
  'This browser cannot decode that video, so no clip can be cut.':
    'Questo browser non può decodificare quel video, quindi non si può tagliare nessuna clip.',
  'Canvas capture is not available in this browser, so rally clips cannot be cut here.':
    'La cattura da canvas non è disponibile in questo browser, quindi qui le clip degli scambi non si possono tagliare.',
  'Clip export cancelled.': 'Esportazione della clip annullata.',
  'The recorder produced an empty clip; nothing was saved.':
    'Il registratore ha prodotto una clip vuota; non è stato salvato niente.',
  // Camera names, passed through t()
  Free: 'Libera',
  TV: 'TV',
  Overhead: 'Dall’alto',
  Courtside: 'A bordo campo',
  'Real camera': 'Camera reale',
  Follow: 'Segui',
  'First person': 'Prima persona',
  'Click a player in the 3D view to follow them. Estimated players are transparent and cast no solid shadow; the ball trail is green when observed, orange when estimated. Touch types are inferred from geometry and can be wrong; “~” marks an estimated contact.':
    'Clicca una giocatrice nella vista 3D per seguirla. Le giocatrici stimate sono trasparenti e non proiettano un’ombra piena; la scia della palla è verde quando è osservata, arancione quando è stimata. I tipi di tocco sono dedotti dalla geometria e possono essere sbagliati; “~” segna un contatto stimato.',
  'Confirmed jersey numbers are shown; unconfirmed players show their label digit.':
    'I numeri di maglia confermati sono mostrati; le giocatrici non confermate mostrano la cifra della loro etichetta.',
  'No numeri.json: jerseys show the label digit, not a real number.':
    'Nessun numeri.json: sulle maglie c’è la cifra dell’etichetta, non un numero vero.',
};
