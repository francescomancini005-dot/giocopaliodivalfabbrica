# Palio di Valfabbrica – il gioco

Gioco amatoriale (non ufficiale) del Palio di Valfabbrica fatto dagli amici del Rione Pedicino.
Si gioca dal browser, su telefono (in orizzontale) o computer.

## Come si gioca
Gioco in 3D con la telecamera alle spalle del cavaliere. Tutto parte da un solo link: nel menu scegli cosa giocare
- **Palio completo**: le quattro prove di qualificazione e lo Scontro Diretto, una dopo l'altra;
- **Allenamento** su una sola prova: Anelli, Saracino o Scontro Diretto (non conta per l'albo d'oro);

poi, nella schermata **Giocatori**, ognuno sceglie il **rione** e uno dei **due cavalli** del rione.

| Tastiera | Telefono | Azione |
|---|---|---|
| W / ↑ | joystick in avanti | accelera (consuma il fiato del cavallo) |
| S / ↓ | joystick indietro | frena; da fermo il cavallo indietreggia |
| A D / ← → | joystick (a sinistra, dove appoggi il pollice) | gira il cavallo: ci si muove liberamente in tutto il campo, in ogni direzione |
| Tasto destro del mouse (tenuto) | – | mira: la lancia segue il mouse (con il tremolio del galoppo) |
| A D / ← → (mentre miri) | ◀ ▶ | sposta la lancia di lato |
| W / ↑ tenuto (mentre miri) | RESPIRA tenuto | trattieni il respiro: il mirino trema meno, ma il respiro dura poco |
| Spazio o tasto sinistro del mouse | pulsante COLPISCI (compare mentre miri, diventa verde nel momento giusto) | colpisci il bersaglio |
| E / Shift | ALLUNGA | (Scontro Diretto) ti sporgi a destra col braccio teso: colpisci da più lontano senza rallentare, ma il mirino trema un po' di più |
| Esc o P | pulsante ❚❚ (in alto a sinistra) | pausa: riprendi, ricomincia la prova, menu principale |

- **Prove di qualificazione** (Pedicino, Badia, Osteria):
  1° giro Anelli → 1° giro Saracino → 2° giro Anelli → 2° giro Saracino.
- **Movimento libero**: il cavallo va dove lo porti, in tutto il campo e in ogni direzione. Prima del via sei libero ovunque; in gara, se non sterzi, il cavallo segue da solo la pista. Tempo e giri contano solo seguendo il percorso (niente scorciatoie); oltre la corda interna è squalifica, la staccionata esterna non si attraversa.
- Segui le **frecce dorate** a terra: portano la lancia all'altezza giusta del bersaglio.
- Troppo veloce in curva il cavallo si allarga verso la staccionata; se tagli la curva abbatti le bandierine (−10). Uscire di pista = squalifica.
- Vicino al bersaglio il gioco va al rallentatore. Il mirino segue il **ritmo del galoppo**: quando diventa **verde** il cavallo è "in volo" e il braccio è fermo, è il momento giusto. La **barra della distanza** mostra quando la lancia arriva al bersaglio (zona verde, "ORA!").
- **Due cavalli per rione**, uno **calmo** e uno **inquieto**: Pedicino Saetta (inquieto) e Brezza (calmo), Badia Quercia (calmo) e Furia (inquieto), Osteria Tramontana (inquieto) e Roccia (calmo).
  - **Calmo**: sgabbia forte (più spunto da fermo, dalla mossa e dopo una frenata), mira più ferma, più fiato, in gabbia si innervosisce piano; un po' meno velocità di punta.
  - **Inquieto**: allunga forte (velocità di punta e volata un po' più alte), ma parte più piano, in gabbia si innervosisce in fretta (rischio impennata) e il mirino trema di più.
  - Tarati con una simulazione del giro: negli Anelli l'inquieto guadagna circa mezzo secondo, nello Scontro il calmo arriva al bersaglio circa 0,4 s prima. I rioni del computer montano un cavallo a sorte; la scelta dei giocatori resta ricordata. Spronare sempre consuma il **fiato**: da stanco il cavallo perde velocità e il mirino trema di più. Caratteristiche in `src/horses.ts`.
- **Palio di giorno o di sera** (pulsante nel menu): di sera il campo è illuminato dai fari.
- **Partenza dalla mossa (Anelli e Saracino)**: si parte nella curva davanti al settore del Pedicino. Prima della **linea della mossa** il cavallo va dove vuoi ma solo al passo o al trotto (S per indietreggiare); passata la linea nel verso di corsa può galoppare. Il tempo parte alla linea del Saracino, dopo circa 80 m di rincorsa. Hai 30 secondi per passare la mossa, poi il cavallo è libero e il tempo parte comunque.
- **Persone in campo**: il giudice di gara vestito di nero (alza la bandiera quando si è pronti, la abbassa al via), il maestro d'armi e un collaboratore del rione in gara; nello Scontro Diretto ci sono quelli di entrambi i rioni, vicino alle gabbie.
- **Gabbie** come quelle vere: telaio in tubolare, pannelli neri imbottiti, ante davanti che si spalancano al via e sbarra dietro che il collaboratore chiude appena il cavallo è entrato (da lì non si esce più). Il cavallo nervoso scalpita e fa tremare la gabbia.
- **Fluidità**: cavalieri e persone vengono preparati nel menu, le corse dei rioni del computer partono da sole, i risultati vanno avanti da soli dopo qualche secondo, il colpo dato un attimo prima della zona verde parte appena ci si entra; zoccoli a tempo e brusio del pubblico.
- **Visuale del cavaliere in mira**: quando inizia la mira la telecamera passa dolcemente negli occhi del cavaliere (si vede la lancia davanti e il bersaglio come lo vede lui), anche nel momento del colpo; finita la mira torna dietro. Si cambia nel menu di pausa: "Visuale in mira: cavaliere / da dietro" (la scelta resta salvata). I replay mantengono le inquadrature esterne.
- **Gabbie (Scontro Diretto)**: si aspetta fuori dalla gabbia con un conto alla rovescia di 60 secondi; si entra con "Entra nella gabbia" (o SPAZIO). Il cavallo **cammina** attorno alla gabbia, si allinea dietro e entra dall'accesso posteriore (le pareti sono solide: non si attraversano nemmeno girando libero prima di entrare). In gabbia non sta mai fermo: sposta il peso, fa mezzo passo avanti e indietro, gira la testa, e più è nervoso più si muove (fino a urtare le pareti). I cancelli si aprono quando siete dentro tutti e due, o allo scadere. In gabbia il cavallo si innervosisce: chi entra presto rischia l'impennata (partenza in ritardo) e una mira più tremolante; chi è ancora fuori allo scadere parte in ritardo.
- **Curve**: tenere la corda a tutta velocità fa perdere l'appoggio al cavallo (rallenta e barcolla); se insisti, il cavallo scivola sul fianco verso l'interno della curva (poi si rialza), il cavaliere finisce a terra seduto e disperato ed è squalificato.
- **Volata**: nell'ultimo rettilineo puoi spingere oltre la velocità massima, ma il fiato finisce il doppio più in fretta. Da stanco il cavallo sbuffa.
- **Condizioni della giornata** (a sorte): vento che sposta la lancia (va compensato) e sabbia pesante (meno tenuta in curva).
- **Scontro Diretto**: il rivale corre davvero (frena in curva, a volte sbanda o cade) e una barra mostra chi è avanti.
- **Campo vero**: 100 × 55 m; i due giri degli Anelli si chiudono in circa 35–36 s (al Palio di solito 37). Il cavallo tiene bene la curva: perde l'appoggio solo se lo si forza davvero a lungo, e nello Scontro rallenta da solo prima delle curve strette.
- **Cadute nello Scontro Diretto**: se un cavaliere cade, l'altro prende il punto **solo se centra il bersaglio**; se sbaglia è 0 a 0 e la prova si ripete.
- **Cavaliere realistico** (grafica Alta e Ultra) creato con MakeHuman: casacca e pantaloni nei colori del rione, casco e stivali.
- In giro il cavaliere tiene la lancia **alta in diagonale** (punta in alto a sinistra) e la **abbassa** negli ultimi metri prima del bersaglio.
- Sella in cuoio e **gualdrappa** con lo stemma, legate allo scheletro del cavallo: si piegano con la schiena e ondeggiano al galoppo.
- **Difficoltà** (in alto a sinistra nel menu): Facile, Normale o Esperto. Cambia tremolio, tolleranza, zona di colpo e bravura degli altri rioni.
- **Primo piano del colpo**: all'impatto il tempo quasi si ferma, la telecamera taglia di lato sul bersaglio (o sul cavaliere nello Scontro), con scossone, anello che vola via o schegge, poi torna dolce dietro il cavaliere. Il cavaliere si raccoglie mentre mira, affonda la lancia e si raddrizza. Le scritte dicono quanto si è vicini al centro: "CENTRO PERFETTO!", "PRESO!", "Di striscio…", "Per un soffio!".
- **Grafica**: luce calda di metà pomeriggio con ombre lunghe e foschia sulle colline; sul computer in Alta colore "da film" (curva morbida, luci calde, vignettatura, grana leggera) e bagliore; in Ultra anche ombre di contatto e scia di velocità a galoppo pieno. Prato e sabbia con chiazze naturali, metalli e cuoio più lucidi, polvere degli zoccoli più ricca, alberi di forme e verdi diversi. Sul telefono in Alta niente effetti a schermo intero (memoria).
- **Mira nitida**: mentre prendi la mira compare in alto a destra la **lente MIRA**, disegnata direttamente sullo schermo (sempre nitida): il bersaglio ingrandito e il mirino nel punto in cui arriverebbe la lancia (verde nel momento di calma della falcata). Il bersaglio in campo è leggermente illuminato e la grana dell'immagine si spegne. Immagine più definita (risoluzione più alta, leggera nitidezza in Alta/Ultra).
- **Dettagli del campo**: gradoni delle tribune con ombre "dipinte", impronte degli zoccoli che restano sulla sabbia, replay del Saracino con la prima inquadratura da telecamera TV in tribuna.
- **Telefono**: corretto il caso in cui, tornando al menu, partiva da solo il Palio completo (il tocco veniva letto due volte).
- **Anelli presi, toccati o mancati**: l'anello preso si infila sulla lancia, scivola verso la mano e ci resta per tutta la corsa (al 1° giro se ne vedono fino a tre); se la punta prende il bordo l'anello si sgancia e cade sulla sabbia (niente punti, "Preso il bordo: cade!"); se lo manchi resta appeso e dondola sul cordino.
- **Anelli sempre più difficili**: misure del regolamento (7, 6, 5 cm), ma il primo ha il mirino più fermo e la zona di colpo più lunga, il terzo il mirino più nervoso e la zona più corta.
- **Replay**: dopo il Saracino si rivede il colpo al rallentatore da tre angolazioni (di lato, dal bersaglio, dall'alto) e il disco con il punto colpito; in classifica ogni Saracino mostra dove è arrivata la lancia. Nello Scontro Diretto, se i colpi arrivano quasi insieme, parte il **fotofinish**.
- I primi due rioni vanno allo **Scontro Diretto**: escono dalle gabbie in diagonale verso l'esterno, fanno ognuno il giro della propria metà del campo (in senso orario) e tornano al centro con il bersaglio sulla **destra**: si colpisce a destra, senza incrociare, e le traiettorie non si incrociano mai. Chi colpisce per primo vince la prova; colpo contemporaneo o bersaglio mancato da entrambi = 0 a 0 e si ripete. Vince chi arriva a 2.

## Gioco in 2
Nel menu, in alto a destra, **Giocatori: 2** (solo sul computer: sul telefono si gioca da soli), poi si sceglie cosa giocare. Nella schermata **Giocatori** ognuno entra premendo il **suo** tasto: ✕ sul proprio controller, oppure Spazio (tastiera W A S D) o Invio (tastiera con le frecce). Il primo che preme è il Giocatore 1, il secondo il Giocatore 2 ("Assegna in automatico" fa da sé). Da lì ognuno comanda solo il suo riquadro: ◀ ▶ cambia rione, ✕ conferma, poi ◀ ▶ sceglie il cavallo e ✕ conferma (○ torna indietro). Un rione confermato non può prenderlo l'altro. Quando siete pronti tutti e due si parte, e **ognuno tiene il suo comando per tutta la partita**:
- **Palio completo**: il terzo rione lo guida il computer, i giocatori corrono a turno la propria tornata ("Giocatore 2 · Osteria: in sella!") e la classifica segna G1 e G2. Allo Scontro Diretto vanno i primi due, come nel regolamento: se ci arrivate **entrambi** lo schermo si divide in verticale (a sinistra il Giocatore 1, a destra il Giocatore 2, ognuno con la sua visuale, la sua mira e la sua lente MIRA); se ci arriva uno solo, corre contro il computer e l'altro guarda.
- **Allenamento in 2 · Anelli o Saracino**: si corre a turno, prima il Giocatore 1 poi il Giocatore 2, e alla fine il confronto (punti, a pari punti vince il tempo più basso) con "Rivincita".
- **Allenamento in 2 · Scontro**: a schermo diviso.

**Chi usa cosa**: si decide nella schermata Giocatori, quindi lo Scontro parte subito con i comandi giusti. Nelle prove a turno conta **solo il comando di chi è in sella** (il controller dell'altro non può disturbare; la pausa con OPTIONS vale per tutti). Il riquadro "Chi usa cosa?" nello Scontro compare solo se non c'è stata la scelta (es. scorciatoie di prova). "Assegna in automatico":
- **due controller**: uno per giocatore (✕ entra in gabbia, R2 sprona, levetta gira, L2 + levetta mira, □ colpisce, R1 allunga);
- **un controller**: il Giocatore 1 usa la tastiera (W A S D, Spazio, E), il Giocatore 2 il controller;
- **nessun controller**: Giocatore 1 con W A S D · Spazio (gabbia e colpo) · E (allunga), Giocatore 2 con le frecce · Invio · Shift destro.

Il tasto premuto per farsi riconoscere non fa entrare in gabbia: ognuno gira libero per il campo e entra quando vuole, con una nuova pressione. Ogni metà dello schermo ha tutte le sue indicazioni: i propri comandi (per muoversi, per entrare, per mirare), dove si trova l'avversario (fuori, sta entrando, in gabbia), il nervosismo, il VIA!, la barra di chi è avanti con i due scudi, fiato e velocità, la distanza dal bersaglio con il tasto per allungarsi e quanto manca all'avversario, e alla fine della prova "PUNTO PER TE!" o "Punto a …".

Mentre uno mira, solo il suo tempo scorre al rallentatore: il verdetto confronta i tempi di gara dei due colpi, quindi resta giusto. Nello schermo diviso la grafica rinuncia agli effetti a schermo intero (le due inquadrature pesano il doppio) e sulle tribune c'è un po' meno pubblico.

**Fluidità**: il pubblico è fatto di persone più leggere (circa 110 triangoli invece di 324) divise in 16 spicchi, e si disegnano solo quelli inquadrati; le gabbie sono unite in pochi pezzi. In corsa la scena è passata da circa 766 mila a 295 mila triangoli, nello schermo diviso da 1,6 milioni a meno di 500 mila. Nel menu di pausa "Contatore FPS" mostra i fotogrammi al secondo.

## Con il controller PlayStation (PC)
Collega il controller (PS4 o PS5, con il cavo o in Bluetooth) e apri il gioco: in alto a sinistra nel menu compare "Controller collegato". Meglio con Chrome o Edge. Il browser vede un controller solo dopo che ci si preme un tasto.

- **Numero fisso**: ogni controller tiene il suo numero; se si scollega (il Bluetooth che si addormenta) e torna, riprende lo stesso, e gli altri non cambiano.
- **Doppioni**: su Windows con Steam o DS4Windows aperti lo stesso controller compare due volte (il PlayStation vero e una copia "Xbox"). Il gioco se ne accorge alla prima pressione (stesso tasto nello stesso istante) e lo conta una volta sola; prima, un solo ✕ registrava entrambi i giocatori sullo stesso controller.
- **Scollegato in corsa**: il gioco va in pausa e dice quale controller ricollegare.
- **Prova controller** (pulsante nel menu, o `?prova=controller`): mostra cosa vede il browser, tasto per tasto, e segnala i doppioni. Si esce con INVIO, con il clic o tenendo premuto OPTIONS.

| Tasto | Cosa fa |
|---|---|
| Levetta sinistra | gira il cavallo; con L2 premuto sposta la mira |
| R2 | sprona |
| L2 (tenuto) | prendi la mira con la levetta |
| □ | colpisci il bersaglio |
| ✕ | conferma, entra nella gabbia, salta il replay |
| ○ | frena / indietro |
| R1 | allungati sul bersaglio (Scontro Diretto) |
| OPTIONS | pausa |
| Croce direzionale o levetta | nei menu passa da un pulsante all'altro; sui drappi dei rioni ◀ ▶ cambia rione, ▲ impostazioni, ▼ pulsanti |

Il controller vibra ai colpi, alle cadute e alla sgabbiata.

## Regole usate
| Prova | Punti | Tempo |
|---|---|---|
| Anelli (2 giri: i tre anelli al 1° giro, il 2° solo velocità) | 7 cm = 15 · 6 cm = 25 · 5 cm = 35 | standard 40 s, ±1 punto per decimo (abbuono solo con almeno un anello) |
| Saracino (1 giro) | bordo esterno 60 · linea 20/60 = 40 · 20 · 10 · resto del disco 2 · fuori 0 | standard 22 s, ±1 punto per decimo (abbuono solo con almeno 2 punti) |

Bandierina abbattuta −10 (conta solo se cade: sfiorata oscilla e resta in piedi, senza penalità). Nello Scontro Diretto la seconda bandierina è squalifica. Le regole sono in `src/rules.ts`, i test in `src/rules.test.ts`.

## Per chi sviluppa
Serve [Node.js](https://nodejs.org) (versione LTS).

```powershell
npm install
npm run dev
```

Poi apri http://localhost:5173. Per provarlo dal telefono, sulla stessa rete Wi‑Fi, apri l'indirizzo "Network" che compare nel terminale.

Scorciatoie per provare una parte sola: `?prova=anelli`, `?prova=saracino`, `?prova=finale` (con `&da=200` si parte già avanti nella tornata), `?prova=controller`.

- `npm test` – controlla i calcoli dei punteggi, i cavalli e il riconoscimento dei controller (`src/gamepad.test.ts`)
- `npm run build` – crea la cartella `dist/` da mettere online (es. Netlify, GitHub Pages)

## Grafica
Nel menu, in alto a destra, si sceglie la grafica (la scelta viene ricordata):
- **Leggera** – telefoni e computer poco potenti: cavallo semplice, niente effetti;
- **Alta** – portatili: cavallo realistico, cielo e materiali realistici, ombre che seguono il cavallo, niente effetti a schermo intero;
- **Ultra** – computer con scheda video dedicata: in più ombre morbide, bagliori, correzione colore, ombre di contatto (SSAO) e sfocatura al rallentatore.

Durante il gioco il tasto **F** mostra il contatore FPS. Se il computer arranca, nei menu la risoluzione si abbassa da sola.

## Sul telefono
- Al primo tocco il gioco va a schermo intero e si blocca in orizzontale (dove il browser lo permette).
- Si può installare come app: menu del browser → **Aggiungi a schermata Home**. Dopo la prima apertura funziona anche senza rete.
- Con grafica Leggera si scaricano circa 7 MB; con Alta/Ultra circa 15 MB.

## Pubblicare online
Il gioco è online su **https://palio-valfabbrica.netlify.app** (Netlify, piano gratuito, accesso libero).

Per pubblicare un aggiornamento (dopo `netlify login` fatto una volta su questo PC):

```
npm run build
npx netlify-cli deploy --prod --dir dist --no-build
```

`npm run build` crea la cartella `dist/` (il gioco completo, va bene su qualsiasi hosting statico). A ogni build il service worker
(`sw.template.js`) riceve un nuovo numero di versione: i telefoni che hanno già il gioco scaricano da soli i file aggiornati.

## Crediti
- Cavallo realistico (grafica Alta): "Horse Rigged All Gaits" di fdoss001 (mesh di Tarnyloo), [BlendSwap](https://blendswap.com/blend/28627), licenza CC0 – convertito con `tools/blender_convert_horse.py`
- Cavallo low-poly (grafica Leggera): "Horse" di Quaternius, licenza CC0
- Cavaliere 3D (grafica Leggera): "Man" di Quaternius, licenza CC0 (crediti in `public/models/CREDITS.txt`)
- Cavaliere realistico (grafica Alta e Ultra): creato con [MPFB / MakeHuman](https://static.makehumancommunity.org), risorse CC0 – generato con `tools/blender_make_rider.py`
- Caratteri: [Cinzel](https://github.com/google/fonts/tree/main/ofl/cinzel) e [Barlow Condensed](https://github.com/google/fonts/tree/main/ofl/barlowcondensed), licenza SIL Open Font License (testi in `public/fonts`)
- Cielo HDRI e texture PBR (sabbia, prato, cemento, cuoio, legno): [Poly Haven](https://polyhaven.com), licenza CC0
- Motore 3D: [Three.js](https://threejs.org) (licenza MIT)
- Stemmi dei rioni: forniti dal Rione Pedicino
