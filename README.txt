Julesangkart
============

Kjør fra denne mappen:
    python3 -m http.server 8714 --bind 127.0.0.1

Åpne http://127.0.0.1:8714/ i en moderne nettleser. Bruk en lokal
HTTP-server, ikke dobbeltklikk på index.html: nettleseren må kunne
hente JSON-filene. Kart, skrifter og kode ligger lokalt. Bare lenker
til kilder og kartleverandøren krever internett.

Dra kartet eller bruk piltastene. Zoom med rullehjulet, to fingre
eller + og -. Kompassknappen eller Home tar deg tilbake til Norge.
Pek på et lys eller bruk Tab for å se sangen. Velg med klikk, trykk
eller Enter. Lukk med Escape eller trykk på kartet. Sanglisten gir
også tilgang til sanger uten dokumentert sted eller utenfor utsnittet.
Tallet ved et lys viser hvor mange oppføringer som ligger i området.

Kartet glir videre når du slipper i fart. Hold stille før du slipper
for å stoppe med én gang. Ny berøring, klikk, rulling eller tastetrykk
avbryter bevegelsen. Etterglidning er slått av ved redusert bevegelse.

Språk / Language
----------------

Velg «English» eller «Norsk» øverst på kartet. Bokmål er standard.
Språkvalget lagres i nettleseren hvis lokal lagring er tillatt.
Byttet beholder kartutsnittet og valget ditt. Grensesnittet ligger
i languages.js, havnavn i atlas.js og stedsopplysninger i songs.json.

Choose English or Norsk above the map. The default is Norwegian Bokmål.
The browser remembers your choice when local storage is available.
Titles, place names and source links stay in their original form.
To translate a song, add an optional "noteEn" string next to its
Norwegian "note" in songs.json. If omitted, the Norwegian note is shown.

GitHub Pages
------------

1. Place the contents of this folder at the root of the branch to
   publish, including index.html, styles.css, app.js, atlas.js, space.js,
   languages.js, songs.json, .nojekyll and the entire assets/ folder.
2. In the repository, open Settings > Pages. Under Build and deployment,
   choose Deploy from a branch. Select the branch and / (root), then Save.
3. After deployment, open the URL shown in Pages, for example
   https://OWNER.github.io/REPOSITORY/
   Check English, open a song and
   reload. The same URL serves both languages. All assets use relative
   URLs, so no custom domain, build step, API or routing rules are needed.

.nojekyll tells GitHub Pages to serve the files as-is. Publish later
changes by updating the files on the selected branch. Everything there,
including the song data, may be publicly accessible.

Legg til en sang
----------------

Kopier en oppføring i songs.json, skill oppføringene med komma og
lagre som UTF-8. Last siden på nytt. Bruk doble anførselstegn og
ikke sett komma etter siste oppføring.

  id            Unik, stabil tekst for denne forbindelsen.
  title         Sangens tittel.
  place         Stedsnavn som vises ved lyset.
  coordinates   [lengdegrad, breddegrad] i desimalgrader (WGS84).
                Vest og sør er negative. Bruk punktum som desimaltegn.
  connection    "tekst", "melodi", "latskriving", "inspirasjon",
                "anledning" (feiringen sangen ble skrevet til),
                "tekstinnspill", "utgivelse", "innspilling",
                "framforing", "originalpremiere" (fransk urfremføring),
                "filmpremiere", "arrangement", "tradisjon" (lokal
                variant) eller "historie" (uten kartpunkt).
  precision     "sted" for et dokumentert sted, "omtrentlig" når
                lyset bare viser en by, bygd eller et område.
  note          Kort, selvstendig forklaring på bokmål. Ikke sangtekst.
  noteEn        Valgfri engelsk oversettelse. Uten den vises norsk tekst.
  source        Full https://-lenke som dokumenterer forbindelsen.
  sourceExtra   Valgfri https://-lenke til en supplerende kilde.

Foretrekk et dokumentert opphav for tekst eller melodi. Når bare en
annen lokal forbindelse er kjent, angi nøyaktig hva lyset viser.
En utgivelse eller innspilling sier ikke hvor sangen ble skrevet.
Ikke bruk opphaverens fødested eller stedet sangen handler om som
erstatning. Uten dokumentert sted bruker du "connection": "historie"
og utelater place, coordinates og precision, som i «Tenn lys».
Sangen får da en plass i sanglisten uten lys på kartet.
Beskriv eventuell usikkerhet. Legg inn separate oppføringer hvis tekst
og melodi har ulikt opphav. Behold de riktige koordinatene selv når flere
sanger deler sted. Lys som ligger tett, får en felles meny. Ugyldige
oppføringer rapporteres med plass i listen, talt fra 1. Ved syntaksfeil
må hele JSON-filen rettes før sangene kan vises.

Kart og lisenser
----------------

Natural Earth (public domain), https://www.naturalearthdata.com/:
  countries-50m.json: world-atlas 2.0.2, Natural Earth 1:50m Admin 0.
  lakes.json: Natural Earth 1:50m Lakes, konvertert til TopoJSON.
  labels.json: Admin 0-etikettpunkter og regionkoder. Intl.DisplayNames
  gir landnavn på bokmål eller engelsk lokalt i nettleseren.
  relief.jpg og nordic.jpg: Shaded Relief SR_HR 2.0.0, nedskalert verdenskart
  og utsnitt (10° V til 45° Ø, 48° N til 75° N). Kartet er generalisert og
  viser ikke nøyaktige administrative grenser eller eiendomsgrenser.

assets/geo.js er en lokal ES-modulpakke laget med esbuild fra d3-geo
3.1.2 og topojson-client 3.1.0. Skrifter: Brygada 1918 og Source Sans 3
fra Fontsource. Lisensene ligger i assets/licenses.txt.
