// Italian translations for App/Projects/Publish/flow strings, keyed by
// the English source string (see core/i18n.ts). Includes the flow
// checklist labels/hints and plainError messages from core/flow.ts,
// which App/Publish translate at render time via t(step.label),
// t(step.hint) and t(error).
export const IT_APP: Record<string, string> = {
  // Language picker (ui/i18n.tsx, shown in the App sidebar)
  Language: 'Lingua',

  // Sidebar navigation and shell
  Projects: 'Progetti',
  Calibration: 'Calibrazione',
  Processing: 'Elaborazione',
  Rallies: 'Scambi',
  'Jersey numbers': 'Numeri di maglia',
  '3D replay': 'Replay 3D',
  Publish: 'Pubblica',
  'Desktop app · local-first, videos never leave this computer':
    'App desktop · tutto in locale, i video non lasciano mai questo computer',
  'Web app · local-first, videos never leave this computer':
    'App web · tutto in locale, i video non lasciano mai questo computer',
  'Your match, step by step': 'La tua partita, passo dopo passo',
  'Next: {hint}': 'Prossimo passo: {hint}',

  // Flow checklist labels (core/flow.ts computeFlow)
  'Pick your match video': 'Scegli il video della partita',
  'Calibrate the court': 'Calibra il campo',
  'Mark the rallies': 'Segna gli scambi',
  'Find ball candidates': 'Trova i candidati palla',
  'Detect the players': 'Rileva chi è in campo',
  'Reconstruct the rallies': 'Ricostruisci gli scambi',
  'Replay + export DVW': 'Replay ed esporta il DVW',

  // Flow checklist hints (core/flow.ts computeFlow)
  'Pick the same video file again — the browser remembers the project, not the video itself.':
    'Scegli di nuovo lo stesso file video: il browser ricorda il progetto, non il video in sé.',
  'One fixed-camera video your browser can play (MP4/H.264 or WebM). It never leaves this computer.':
    'Un video a camera fissa che il browser riesce a riprodurre (MP4/H.264 o WebM). Non lascia mai questo computer.',
  'Click the known court points on a frame from your video. Without this, positions cannot be measured.':
    'Clicca i punti noti del campo su un fotogramma del video. Senza calibrazione le posizioni non si possono misurare.',
  'Mark each rally start/end and winner. The score you mark is the ground truth for everything after.':
    'Segna inizio, fine e vincitore di ogni scambio. Il punteggio che segni è la verità di riferimento per tutto il resto.',
  'Runs in your browser on a segment. Well under real time — start with one rally, not a whole set.':
    'Gira nel browser su un segmento. Molto più lento del tempo reale: comincia da uno scambio, non da un set intero.',
  'Needs the 36 MB YOLOX model once (licence shown, your click). If the download is blocked, the app guides you to save and pick the file.':
    'Serve una sola volta il modello YOLOX da 36 MB (licenza mostrata, lo scarichi con un clic). Se il download è bloccato, l\'app ti guida a salvare e scegliere il file.',
  'Joins ball, players, calibration and rallies into the 3D result, with observed/estimated/lost quality per rally.':
    'Unisce palla, giocatrici e giocatori, calibrazione e scambi nel risultato 3D, con qualità osservato/stimato/perso per ogni scambio.',
  'Watch the synced 3D replay, download data.json, or export a .dvw scout for OpenVolleyScout (video + DVW).':
    'Guarda il replay 3D sincronizzato, scarica data.json o esporta uno scout .dvw per OpenVolleyScout (video + DVW).',

  // plainError messages (core/flow.ts), translated at render time
  'The browser ran out of storage for this site. Download data.json now, then free space (shorter segments store much less) and try again.':
    'Il browser ha esaurito lo spazio di archiviazione per questo sito. Scarica subito data.json, poi libera spazio (segmenti più corti occupano molto meno) e riprova.',
  'The model download was blocked by the browser (the official file sends no CORS headers). Use the guided route: open the official link, save yolox_s.onnx, then pick it here — it is verified and cached.':
    'Il download del modello è stato bloccato dal browser (il file ufficiale non invia header CORS). Usa la procedura guidata: apri il link ufficiale, salva yolox_s.onnx, poi scegli il file qui: viene verificato e messo in cache.',
  'This browser cannot decode that video. Use MP4 (H.264) or WebM — most phone recordings are fine, exotic codecs are not.':
    'Questo browser non riesce a decodificare quel video. Usa MP4 (H.264) o WebM: la maggior parte delle registrazioni da telefono va bene, i codec esotici no.',
  'No calibration saved yet. Go to Calibration and click the court points first — positions cannot be measured without it.':
    'Nessuna calibrazione salvata. Vai in Calibrazione e clicca prima i punti del campo: senza, le posizioni non si possono misurare.',
  'No rallies marked yet. Go to Rallies and mark at least one rally (start, end, winner) first.':
    'Nessuno scambio segnato. Vai in Scambi e segna prima almeno uno scambio (inizio, fine, vincitore).',
  'No ball candidates saved yet. Run “Find ball candidates” on a segment first.':
    'Nessun candidato palla salvato. Esegui prima «Trova i candidati palla» su un segmento.',
  'No player detections saved yet. Run “Detect persons” on the same segment first.':
    'Nessun rilevamento di giocatrici e giocatori salvato. Esegui prima «Rileva le persone» sullo stesso segmento.',
  'Ball and player results cover different segments. Run both on the same segment, then reconstruct.':
    'I risultati di palla e di giocatrici e giocatori coprono segmenti diversi. Eseguili entrambi sullo stesso segmento, poi ricostruisci.',
  'Cancelled. Nothing was lost — saved steps stay saved, and you can run this again.':
    'Annullato. Non hai perso nulla: i passi salvati restano salvati e puoi riprovare quando vuoi.',

  // Projects / New match
  'New match': 'Nuova partita',
  'Turn one fixed-camera match video into a 3D replay. Nothing to install, and the video never leaves this computer: everything runs in your browser, and the file is not uploaded anywhere.':
    'Trasforma il video di una partita a camera fissa in un replay 3D. Niente da installare e il video non lascia mai questo computer: tutto gira nel browser e il file non viene caricato da nessuna parte.',
  'Pick your video below — once.': 'Scegli il video qui sotto, una volta sola.',
  'Calibration and rally marking reuse it, so you do not pick it again on every screen.':
    'Calibrazione e segnatura degli scambi lo riusano, così non devi sceglierlo di nuovo a ogni schermata.',
  'Calibrate the court.': 'Calibra il campo.',
  'Click the known court points on a frame from your video, then download calib.json.':
    'Clicca i punti noti del campo su un fotogramma del video, poi scarica calib.json.',
  'Mark the rallies.': 'Segna gli scambi.',
  'Later, confirm the jersey numbers.': 'Più avanti conferma i numeri di maglia.',
  'Download the starter config.json.': 'Scarica il config.json iniziale.',
  'Keep it with calib.json and rallies.csv in one folder, next to the video.':
    'Tienilo con calib.json e rallies.csv in un\'unica cartella, accanto al video.',
  'Honest limits — read before you start': 'Limiti onesti: leggili prima di iniziare',
  'One fixed camera.': 'Una sola camera fissa.',
  'The camera must not move during the match; a phone on a tripod behind the court works, a panning broadcast does not.':
    'La camera non deve muoversi durante la partita; un telefono su treppiede dietro il campo va bene, una ripresa televisiva con panoramiche no.',
  'Processing is slow.': 'L\'elaborazione è lenta.',
  'Everything runs in your browser, well under real time (player detection is the slowest step). Start with one rally or a short segment, not a whole set; progress and cancel are always shown, and finished steps stay saved after a reload.':
    'Tutto gira nel browser, molto più lento del tempo reale (il rilevamento di giocatrici e giocatori è il passo più lento). Comincia da uno scambio o un segmento corto, non da un set intero; avanzamento e annullamento sono sempre visibili e i passi finiti restano salvati anche dopo un ricaricamento.',
  'Browser-decodable formats only.': 'Solo formati decodificabili dal browser.',
  'Only videos your browser can decode (MP4/H.264, WebM). Most phone recordings are fine.':
    'Solo video che il browser riesce a decodificare (MP4/H.264, WebM). La maggior parte delle registrazioni da telefono va bene.',
  'Observed vs estimated.': 'Osservato o stimato.',
  'The 3D result distinguishes what was actually detected from what was reconstructed between detections, with a quality percentage per rally. Touch types and statistics evaluations are inferred and can be wrong; blocks are often missed.':
    'Il risultato 3D distingue ciò che è stato davvero rilevato da ciò che è stato ricostruito tra un rilevamento e l\'altro, con una percentuale di qualità per scambio. Tipi di tocco e valutazioni statistiche sono dedotti e possono essere sbagliati; i muri spesso sfuggono.',
  'Jersey numbers are not read automatically.':
    'I numeri di maglia non vengono letti in automatico.',
  'Confirm them yourself on the Jersey numbers screen, or exports use declared placeholder numbers.':
    'Confermali tu nella schermata Numeri di maglia, altrimenti gli export usano numeri segnaposto dichiarati.',
  'Your video stays here.': 'Il video resta qui.',
  'Nothing is uploaded. After a reload you pick the same file again — the project, calibration, rallies and results are remembered, the video bytes are not stored.':
    'Niente viene caricato online. Dopo un ricaricamento scegli di nuovo lo stesso file: progetto, calibrazione, scambi e risultati vengono ricordati, i byte del video no.',
  'Pick the same video again': 'Scegli di nuovo lo stesso video',
  'Pick a different video': 'Scegli un video diverso',
  'Your match video': 'Il video della tua partita',
  'Reading video…': 'Lettura del video…',
  'The browser could not read this video’s duration, so no starter config.json can be generated yet. Calibration and rally marking can still be tried.':
    'Il browser non è riuscito a leggere la durata di questo video, quindi per ora non si può generare il config.json iniziale. Calibrazione e segnatura degli scambi si possono comunque provare.',
  'This browser cannot decode that video. Use a browser-decodable format such as MP4 (H.264) or WebM — most phone recordings are fine, exotic codecs are not.':
    'Questo browser non riesce a decodificare quel video. Usa un formato decodificabile dal browser, come MP4 (H.264) o WebM: la maggior parte delle registrazioni da telefono va bene, i codec esotici no.',
  'Saved project — video needed again': 'Progetto salvato: serve di nuovo il video',
  'Your project': 'Il tuo progetto',
  'This browser remembers the project below, but not the video itself (by design: the video never leaves your computer, and it is too big to store here). Pick {name} again above to continue where you left off.':
    'Questo browser ricorda il progetto qui sotto, ma non il video in sé (di proposito: il video non lascia mai il tuo computer ed è troppo grande da conservare qui). Scegli di nuovo {name} qui sopra per riprendere da dove avevi lasciato.',
  Title: 'Titolo',
  'Project title': 'Titolo del progetto',
  Video: 'Video',
  '{name} · {size} · loaded in this session ✓':
    '{name} · {size} · caricato in questa sessione ✓',
  '{name} · {size} · not loaded in this session':
    '{name} · {size} · non caricato in questa sessione',
  Duration: 'Durata',
  Dimensions: 'Dimensioni',
  unknown: 'non disponibile',
  '1 · Calibrate on this video': '1 · Calibra su questo video',
  '2 · Mark rallies': '2 · Segna gli scambi',
  'Download starter config.json': 'Scarica il config.json iniziale',
  'Forget saved project': 'Dimentica il progetto salvato',
  'The starter config.json covers the whole file (offset 0, from 0 to {duration}), with default Red/Blue teams. Put it in a folder with the video, calib.json and rallies.csv:':
    'Il config.json iniziale copre l\'intero file (offset 0, da 0 a {duration}), con le squadre predefinite Rossa/Blu. Mettilo in una cartella con il video, calib.json e rallies.csv:',
  'No starter config.json yet: the video duration is unknown, and the pipeline needs a real end time rather than a guessed one.':
    'Ancora nessun config.json iniziale: la durata del video è sconosciuta e la pipeline ha bisogno di un tempo di fine vero, non indovinato.',
  'Existing match folder': 'Cartella di una partita esistente',
  'A match is also a folder like partite/demo: config.json, calib.json, rallies.csv, numeri.json, work/, out/. The Python pipeline stays available as an alternative engine; the app drives the same files.':
    'Una partita è anche una cartella come partite/demo: config.json, calib.json, rallies.csv, numeri.json, work/, out/. La pipeline Python resta disponibile come motore alternativo; l\'app gestisce gli stessi file.',

  // Publish
  'Publish / export': 'Pubblica / esporta',
  'Two ways out, both local files: data.json (the full reconstruction, for the 3D replay) and a DataVolley .dvw scout for statistics in OpenVolleyScout — open your video plus the .dvw there and every action is synced to the footage.':
    'Due vie d\'uscita, entrambe file locali: data.json (la ricostruzione completa, per il replay 3D) e uno scout DataVolley .dvw per le statistiche in OpenVolleyScout: apri lì il video insieme al .dvw e ogni azione è sincronizzata con le immagini.',
  'browser reconstruction saved on this computer':
    'ricostruzione dal browser salvata su questo computer',
  'That file has no rallies — pick a data.json from a reconstruction.':
    'Quel file non contiene scambi: scegli un data.json proveniente da una ricostruzione.',
  'Reconstruction ready': 'Ricostruzione pronta',
  'Source: {source}. {n} rallies, final score {a}-{b} (Red-Blue).':
    'Origine: {source}. {n} scambi, punteggio finale {a}-{b} (Rossa-Blu).',
  'Source: {source}. {n} rallies.': 'Origine: {source}. {n} scambi.',
  'Download data.json': 'Scarica data.json',
  'Home team in DVW': 'Squadra di casa nel DVW',
  'Red (left in video)': 'Rossa (a sinistra nel video)',
  'Blue (right in video)': 'Blu (a destra nel video)',
  'Export .dvw for OpenVolleyScout': 'Esporta il .dvw per OpenVolleyScout',
  'Before trusting the statistics: jersey numbers come from your confirmations on the Jersey numbers screen — without them the file uses declared placeholder numbers 1–6. Evaluations are conservative estimates from rally outcomes, lineups start from the first rally and rotate on side-outs, and no substitutions or libero swaps are invented. Confirm lineups in OpenVolleyScout before using rotation statistics.':
    'Prima di fidarti delle statistiche: i numeri di maglia vengono dalle tue conferme nella schermata Numeri di maglia; senza, il file usa i numeri segnaposto dichiarati 1–6. Le valutazioni sono stime prudenti dedotte dall\'esito degli scambi, le formazioni partono dal primo scambio e ruotano a ogni cambio palla, e non vengono inventati né sostituzioni né scambi del libero. Conferma le formazioni in OpenVolleyScout prima di usare le statistiche sulle rotazioni.',
  'Exported: {rows} scout rows ({touches} touches, {points} points), final score {a}-{b} (home-away).':
    'Esportato: {rows} righe scout ({touches} tocchi, {points} punti), punteggio finale {a}-{b} (casa-ospiti).',
  'Placeholder numbers are declared in the file.':
    'I numeri segnaposto sono dichiarati nel file.',
  '{n} generic contacts were omitted rather than invented.':
    '{n} contatti generici sono stati omessi invece di essere inventati.',
  'No reconstruction saved on this computer yet. Finish the checklist on the left (calibrate → mark rallies → ball → players → reconstruct), or load an existing data.json below.':
    'Nessuna ricostruzione salvata su questo computer. Completa la checklist a sinistra (calibra → segna gli scambi → palla → giocatrici e giocatori → ricostruisci) oppure carica qui sotto un data.json esistente.',
  'Load a data.json instead': 'Oppure carica un data.json',
};
