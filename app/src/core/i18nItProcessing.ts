// Italian translations for Processing strings, keyed by English source.
// Also holds the strings Processing displays indirectly: step titles
// (core/project.ts STEPS), step badges, saved step notes, config
// warnings (core/project.ts) and plainError messages (core/flow.ts).
export const IT_PROCESSING: Record<string, string> = {
  // Screen, desktop project bar and steps table
  Processing: 'Elaborazione',
  'Enter the match folder path (for example partite/demo) and open the project.':
    'Inserisci il percorso della cartella della partita (per esempio partite/demo) e apri il progetto.',
  'Browser processing (W2-W4): ball, players and reconstruction run locally on the picked video.':
    'Elaborazione nel browser (W2-W4): palla, giocatrici e ricostruzione girano in locale sul video scelto.',
  'The steps below are the desktop Python pipeline, listed for reference. On the web, ball candidates, player detection and reconstruction above run locally in your browser on the picked video.':
    'I passaggi qui sotto sono la pipeline Python desktop, elencati come riferimento. Sul web, i candidati palla, il rilevamento delle giocatrici e la ricostruzione qui sopra girano in locale nel tuo browser sul video scelto.',
  'Match folder, e.g. partite/demo': 'Cartella della partita, es. partite/demo',
  'Open project': 'Apri progetto',
  'Run next': 'Esegui il prossimo',
  'Run all remaining': 'Esegui tutti quelli rimasti',
  Cancel: 'Annulla',
  'Opening…': 'Apertura…',
  'No config.json in this folder — is it a match folder?':
    'Nessun config.json in questa cartella — è una cartella di partita?',
  'config.json is not valid JSON.': 'config.json non è JSON valido.',
  'Project {name} open. {state}': 'Progetto {name} aperto. {state}',
  'State restored from app.json.': 'Stato ripristinato da app.json.',
  'State inferred from files present.': 'Stato dedotto dai file presenti.',
  'Could not open: {error}': 'Impossibile aprire: {error}',
  'No script step left to run.': 'Nessun passaggio con script rimasto da eseguire.',
  'Files: config.json {config} · calib.json {calib} · rallies.csv {rallies} · numeri.json {numbers}':
    'File: config.json {config} · calib.json {calib} · rallies.csv {rallies} · numeri.json {numbers}',
  'click step': 'passaggio manuale',
  Run: 'Esegui',
  'Mark done': 'Segna come fatto',
  'Mark todo': 'Segna come da fare',
  'Pipeline log will appear here.': 'Il log della pipeline apparirà qui.',

  // Step titles (core/project.ts STEPS, displayed via t(step.title))
  Calibration: 'Calibrazione',
  Background: 'Sfondo',
  'Ball candidates': 'Candidati palla',
  'Ball flights': 'Traiettorie della palla',
  'Rally candidates': 'Candidati scambi',
  'Mark rallies': 'Segna gli scambi',
  'Player detection': 'Rilevamento delle giocatrici',
  'Export 3D data': 'Esporta dati 3D',
  'Cut rally videos': 'Taglia i video degli scambi',
  'Jersey numbers': 'Numeri di maglia',

  // Step badges (display only; stored state stays English)
  todo: 'da fare',
  running: 'in corso',
  done: 'fatto',
  'stale — redo': 'obsoleto — da rifare',
  failed: 'fallito',

  // Saved step notes (persisted in English, translated on display)
  'interrupted (app closed while running)': 'interrotto (app chiusa durante l’esecuzione)',
  'calib.json present': 'calib.json presente',
  'rallies.csv present': 'rallies.csv presente',
  'numeri.json present': 'numeri.json presente',
  cancelled: 'annullato',
  'see log': 'vedi il log',

  // Config warnings (core/project.ts configWarnings)
  'out points at the published demo folder; steps 6-7 would overwrite it.':
    'out punta alla cartella della demo pubblicata; i passaggi 6-7 la sovrascriverebbero.',
  'end must be after start.': 'end deve essere dopo start.',
  'No video file set.': 'Nessun file video impostato.',

  // Desktop model offer and parity probe
  'Person-detection model (YOLOX-s):': 'Modello di rilevamento persone (YOLOX-s):',
  'present in the match folder ✓': 'presente nella cartella della partita ✓',
  'not downloaded yet. One click fetches it from the official Megvii release ({size} MB, licence {licence}), verifies its SHA-256, and saves it in the match folder. Nothing is downloaded until you click.':
    'non ancora scaricato. Un clic lo prende dalla release ufficiale Megvii ({size} MB, licenza {licence}), ne verifica lo SHA-256 e lo salva nella cartella della partita. Niente viene scaricato finché non clicchi.',
  'Downloading…': 'Download in corso…',
  'Download model': 'Scarica il modello',
  'Parity probe at match time (s):': 'Prova di parità al tempo di partita (s):',
  'Detecting…': 'Rilevamento…',
  'Detect persons (Rust)': 'Rileva persone (Rust)',

  // Shared bits
  from: 'da',
  to: 'a',
  'Segment start (s)': 'Inizio segmento (s)',
  'Segment end (s)': 'Fine segmento (s)',
  'Done:': 'Fatto:',
  yes: 'sì',
  no: 'no',

  // Web ball candidates (W2)
  'Pick your match video on the Projects screen first; then ball candidates can run here, entirely in your browser.':
    'Scegli prima il video della partita nella schermata Progetti; poi i candidati palla possono girare qui, interamente nel tuo browser.',
  'Ball candidates in the browser (W2) on {file}: median background, then every frame of the segment at 30 fps, same differencing as the desktop pipeline. Segment in file seconds{rally}. Seeking is slow: expect well under real time on a whole set.':
    'Candidati palla nel browser (W2) su {file}: sfondo mediano, poi ogni fotogramma del segmento a 30 fps, stessa differenza rispetto allo sfondo della pipeline desktop. Segmento in secondi del file{rally}. Lo scorrimento nel video è lento: su un set intero aspettati tempi ben più lunghi del tempo reale.',
  ' (prefilled with your first marked rally)': ' (precompilato con il tuo primo scambio segnato)',
  ' (default: first minute)': ' (predefinito: primo minuto)',
  'Finding…': 'Ricerca…',
  'Find ball candidates (browser)': 'Trova candidati palla (browser)',
  'background frames': 'fotogrammi di sfondo',
  'ball candidates': 'candidati palla',
  '{candidates} ball candidates': '{candidates} candidati palla',
  'in {frames} frames ({perFrame}/frame), {blobs} person blobs, {width}x{height}, segment {start}–{end} s, in {seconds} s ({fps} frames/s effective).':
    'in {frames} fotogrammi ({perFrame}/fotogramma), {blobs} macchie di persone, {width}x{height}, segmento {start}–{end} s, in {seconds} s ({fps} fotogrammi/s effettivi).',
  'Saved in this browser for the reconstruction phase.':
    'Salvati in questo browser per la fase di ricostruzione.',
  'Too large for browser storage: summary only, candidates not saved.':
    'Troppo grandi per lo spazio del browser: solo riepilogo, candidati non salvati.',

  // Web player detection (W3) and model offer
  'Player detection in the browser (W3) on {file}: YOLOX-s person model at 6 fps, same tiles/decode/NMS and jersey colours as the desktop pipeline. WASM threads run when this page is cross-origin isolated (a service worker adds the headers GitHub Pages cannot; first visit reloads once), otherwise it falls back to one thread — either way expect well under real time.':
    'Rilevamento delle giocatrici nel browser (W3) su {file}: modello YOLOX-s per le persone a 6 fps, stessi riquadri/decodifica/NMS e colori di maglia della pipeline desktop. I thread WASM funzionano quando questa pagina è isolata cross-origin (un service worker aggiunge le intestazioni che GitHub Pages non può; alla prima visita ricarica una volta), altrimenti ripiega su un solo thread — in entrambi i casi aspettati tempi ben più lunghi del tempo reale.',
  'The model is not in this browser yet. It is the official Megvii YOLOX-s file, {size} MB, licence {licence}, from {url}. Nothing downloads until you click; the file is verified against SHA-256 {sha}… and cached in this browser for every match. GitHub usually blocks direct browser downloads of release files, so the guided route may be needed: download the file from the link, then pick it here.':
    'Il modello non è ancora in questo browser. È il file ufficiale Megvii YOLOX-s, {size} MB, licenza {licence}, da {url}. Niente viene scaricato finché non clicchi; il file viene verificato con SHA-256 {sha}… e conservato in questo browser per ogni partita. GitHub di solito blocca i download diretti dei file di release dal browser, quindi potrebbe servire la strada guidata: scarica il file dal link, poi selezionalo qui.',
  'Download model (one click)': 'Scarica il modello (un clic)',
  'Official download link': 'Link ufficiale di download',
  'Pick downloaded yolox_s.onnx': 'Seleziona yolox_s.onnx scaricato',
  'Detect persons (browser)': 'Rileva persone (browser)',
  'model cached ✓': 'modello conservato ✓',
  'downloading model': 'download del modello',
  'detecting persons': 'rilevamento persone',
  '{persons} person detections': '{persons} rilevamenti di persone',
  'in {frames} frames ({perFrame}/frame) at 6 fps, {width}x{height}, segment {start}–{end} s, in {seconds} s ({fps} frames/s effective, {threads} WASM thread(s), cross-origin isolated: {isolated}).':
    'in {frames} fotogrammi ({perFrame}/fotogramma) a 6 fps, {width}x{height}, segmento {start}–{end} s, in {seconds} s ({fps} fotogrammi/s effettivi, {threads} thread WASM, isolamento cross-origin: {isolated}).',
  'Boxes and jersey colours saved in this browser for the reconstruction phase.':
    'Riquadri e colori di maglia salvati in questo browser per la fase di ricostruzione.',
  'Too large for browser storage: summary only, detections not saved.':
    'Troppo grandi per lo spazio del browser: solo riepilogo, rilevamenti non salvati.',

  // Web reconstruction (W4) and quality table
  'Reconstruction in the browser (W4): joins the saved ball candidates and player detections with your calibration and marked rallies into the same data.json the desktop pipeline writes — flights, contacts, touch types, observed/estimated/lost quality per rally. Team assignment near the net uses the red-vs-non-red jersey rule tuned to the demo gym; block detection is weak, as on desktop.':
    'Ricostruzione nel browser (W4): unisce i candidati palla e i rilevamenti delle giocatrici salvati con la tua calibrazione e gli scambi segnati, nello stesso data.json che scrive la pipeline desktop — traiettorie, contatti, tipi di tocco, qualità osservata/stimata/persa per scambio. L’assegnazione alle squadre vicino a rete usa la regola maglia rossa contro non rossa, calibrata sulla palestra della demo; il rilevamento del muro è debole, come su desktop.',
  'Reconstructing…': 'Ricostruzione…',
  'Reconstruct (browser)': 'Ricostruisci (browser)',
  'Download data.json': 'Scarica data.json',
  'saved — open it from the 3D replay screen': 'salvato — aprilo dalla schermata del replay 3D',
  'linking ball flights…': 'collegamento delle traiettorie della palla…',
  'linking ball flights… {done}/{total} frames':
    'collegamento delle traiettorie della palla… {done}/{total} fotogrammi',
  'reconstructing rallies…': 'ricostruzione degli scambi…',
  'reconstructing rallies… {done}/{total}': 'ricostruzione degli scambi… {done}/{total}',
  'Rally {n}': 'Scambio {n}',
  'Rally {n}: no player detections stored for its window.':
    'Scambio {n}: nessun rilevamento delle giocatrici salvato per la sua finestra.',
  'Rally {n}: reconstruction failed ({error}).':
    'Scambio {n}: ricostruzione fallita ({error}).',
  'ball observed {obs}% · estimated {est}% · lost {lost}%':
    'palla osservata {obs}% · stimata {est}% · persa {lost}%',
  'players {players} ({percent}% observed)': 'giocatrici {players} ({percent}% osservate)',
  '{events} events': '{events} eventi',

  // Log lines written by this screen (pipeline stdout passes through)
  '[app] could not write app.json: {error}': '[app] impossibile scrivere app.json: {error}',
  '[app] model downloaded and verified: {path}': '[app] modello scaricato e verificato: {path}',
  '[app] model download failed: {error}': '[app] download del modello fallito: {error}',
  '[probe] Rust detection at match time {time}s: {count} persons':
    '[probe] rilevamento Rust al tempo di partita {time}s: {count} persone',
  '[probe] failed: {error}': '[probe] fallito: {error}',
  '[app] app.json is not valid JSON; starting from the files present.':
    '[app] app.json non è JSON valido; si parte dai file presenti.',
  '\n[app] {title} — python3 ../../pipeline/{script}':
    '\n[app] {title} — python3 ../../pipeline/{script}',
  '[app] {title} done in {duration}.': '[app] {title} fatto in {duration}.',
  '[app] {title} cancelled.': '[app] {title} annullato.',
  '[app] {title} FAILED after {duration} — see log above.':
    '[app] {title} FALLITO dopo {duration} — vedi il log qui sopra.',
  '[app] {title} could not start: {error}': '[app] {title} non è potuto partire: {error}',
  '[app] All script steps are done.': '[app] Tutti i passaggi con script sono fatti.',
  '[app] Cancelling…': '[app] Annullamento…',
  '[app] Nothing was running.': '[app] Non stava girando niente.',
  '[web] median background from {count} frames ({width}x{height})':
    '[web] sfondo mediano da {count} fotogrammi ({width}x{height})',
  '[web] ball candidates: {candidates} in {frames} frames ({perFrame}/frame), {blobs} person blobs, {seconds} s ({fps} frames/s effective)':
    '[web] candidati palla: {candidates} in {frames} fotogrammi ({perFrame}/fotogramma), {blobs} macchie di persone, {seconds} s ({fps} fotogrammi/s effettivi)',
  '[web] ball candidates cancelled.': '[web] candidati palla annullati.',
  '[web] ball candidates failed: {error}': '[web] candidati palla falliti: {error}',
  '[web] YOLOX model downloaded, SHA-256 verified, cached in this browser.':
    '[web] modello YOLOX scaricato, SHA-256 verificato, conservato in questo browser.',
  '[web] YOLOX model verified (SHA-256) and cached in this browser.':
    '[web] modello YOLOX verificato (SHA-256) e conservato in questo browser.',
  '[web] persons: {persons} in {frames} frames ({perFrame}/frame) at 6 fps, {seconds} s ({fps} frames/s effective), {threads} WASM thread(s), cross-origin isolated: {isolated}':
    '[web] persone: {persons} in {frames} fotogrammi ({perFrame}/fotogramma) a 6 fps, {seconds} s ({fps} fotogrammi/s effettivi), {threads} thread WASM, isolamento cross-origin: {isolated}',
  '[web] player detection cancelled.': '[web] rilevamento delle giocatrici annullato.',
  '[web] player detection failed: {error}': '[web] rilevamento delle giocatrici fallito: {error}',
  '[web] reconstructing segment {start}-{end} s (file time), offset {offset} s':
    '[web] ricostruzione del segmento {start}-{end} s (tempo del file), offset {offset} s',
  '[web] {count} ball flights linked': '[web] {count} traiettorie della palla collegate',
  '[web] reconstruction too large for IndexedDB; download it.':
    '[web] ricostruzione troppo grande per IndexedDB; scaricala.',
  '[web] reconstruction done in {seconds} s: {count} rallies, {quality}':
    '[web] ricostruzione fatta in {seconds} s: {count} scambi, {quality}',
  '#{n} obs {obs}% est {est}% lost {lost}%': '#{n} oss {obs}% stim {est}% persa {lost}%',
  '[web] reconstruction failed: {error}': '[web] ricostruzione fallita: {error}',

  // Errors thrown here, shown via t(plainError(...)) or in the log
  'Model not cached yet — download or pick it first.':
    'Modello non ancora conservato — scaricalo o selezionalo prima.',
  'No ball candidates saved — run Find ball candidates first.':
    'Nessun candidato palla salvato — esegui prima Trova candidati palla.',
  'No player detections saved — run Detect persons first.':
    'Nessun rilevamento delle giocatrici salvato — esegui prima Rileva persone.',
  'No calibration saved — calibrate (or load calib.json) first.':
    'Nessuna calibrazione salvata — calibra prima (o carica calib.json).',
  'No marked rallies — mark rallies first.':
    'Nessuno scambio segnato — segna prima gli scambi.',
  'Ball and player segments barely overlap; run both on the same segment.':
    'I segmenti di palla e giocatrici si sovrappongono appena; esegui entrambi sullo stesso segmento.',
  'Cancelled.': 'Annullato.',

  // plainError messages (core/flow.ts), wrapped in t() at display
  'The browser ran out of storage for this site. Download data.json now, then free space (shorter segments store much less) and try again.':
    'Il browser ha esaurito lo spazio per questo sito. Scarica subito data.json, poi libera spazio (segmenti più corti occupano molto meno) e riprova.',
  'The model download was blocked by the browser (the official file sends no CORS headers). Use the guided route: open the official link, save yolox_s.onnx, then pick it here — it is verified and cached.':
    'Il download del modello è stato bloccato dal browser (il file ufficiale non invia intestazioni CORS). Usa la strada guidata: apri il link ufficiale, salva yolox_s.onnx, poi selezionalo qui — viene verificato e conservato.',
  'This browser cannot decode that video. Use MP4 (H.264) or WebM — most phone recordings are fine, exotic codecs are not.':
    'Questo browser non riesce a decodificare quel video. Usa MP4 (H.264) o WebM — la maggior parte delle registrazioni da telefono va bene, i codec esotici no.',
  'No calibration saved yet. Go to Calibration and click the court points first — positions cannot be measured without it.':
    'Nessuna calibrazione salvata. Vai in Calibrazione e clicca prima i punti del campo — senza, le posizioni non si possono misurare.',
  'No rallies marked yet. Go to Rallies and mark at least one rally (start, end, winner) first.':
    'Nessuno scambio segnato. Vai in Scambi e segna prima almeno uno scambio (inizio, fine, vincitore).',
  'No ball candidates saved yet. Run “Find ball candidates” on a segment first.':
    'Nessun candidato palla salvato. Esegui prima «Trova candidati palla» su un segmento.',
  'No player detections saved yet. Run “Detect persons” on the same segment first.':
    'Nessun rilevamento delle giocatrici salvato. Esegui prima «Rileva persone» sullo stesso segmento.',
  'Ball and player results cover different segments. Run both on the same segment, then reconstruct.':
    'I risultati di palla e giocatrici coprono segmenti diversi. Esegui entrambi sullo stesso segmento, poi ricostruisci.',
  'Cancelled. Nothing was lost — saved steps stay saved, and you can run this again.':
    'Annullato. Non è andato perso niente — i passaggi salvati restano salvati e puoi rieseguirlo.',
};
