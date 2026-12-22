# ImpactO

ImpactO verbindet Strategie, Ziele und fachliche Einschätzungen für die Kinder- und Jugendhilfe. Dieser Stand deckt den Kern von Phase 1 ab. Die Entwicklungsumgebung ist für Tests mit fiktiven oder aggregierten Angaben vorgesehen. Bitte keine personenbezogenen Falldaten eintragen.

## Optionale Verbindung mit ProDo

Setze im ImpactO-Server `PRODO_URL` auf die HTTPS-Adresse des ProDo-Teamservers und dort `IMPACTO_URL` auf die HTTPS-Adresse von ImpactO. Hinterlege ein gemeinsames zufälliges Geheimnis (32 Zufallsbytes als Hexwert) ausschließlich in den Serverumgebungen als `PRODO_BRIDGE_KEY` bzw. `IMPACTO_BRIDGE_KEY`. Ohne Konfiguration bleibt die Funktion ausgeblendet.

Erzeuge in ProDo unter **Einstellungen → ImpactO verbinden** einen persönlichen Einmalcode und gib ihn in ImpactO unter **Einstellungen → Verbindungen** innerhalb von zehn Minuten ein. Erst dann zeigt eine Maßnahme die Umsetzung in ProDo. Beide Apps prüfen die jeweiligen Zugriffsrechte.

Du kannst ein Projekt oder ein Board anlegen oder ein bestehendes Board zuordnen. Übertragen werden Titel, Zeitraum und Frist. Wähle bei Bedarf eine verantwortliche Person aus ProDo und gib Beschreibung und Ziel gesondert frei. Geänderte Angaben kannst du gezielt aktualisieren. Der Kartenfortschritt wird bei Rückkehr zum Fenster und alle 30 Sekunden bei sichtbarer Ansicht abgerufen. Er verändert die fachliche Bewertung in ImpactO nicht.

„Verknüpfung lösen“ entfernt die Zuordnung und den Maßnahmenkontext vom Board. „Konto trennen“ beendet nur deinen persönlichen Zugriff. Projekte, Boards und Karten bleiben in beiden Fällen erhalten.

## Lokal mit Docker Compose starten

1. Kopiere `.env.example` nach `.env`. Ersetze beide DB-Platzhalter durch denselben zufälligen Hexwert und wähle ein separates langes Administrationspasswort. Ein zufälliger Wert lässt sich jeweils mit `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"` erzeugen.
2. Setze für lokale Beispieldaten optional `ENABLE_DEMO=true`. Der Knopf „Demo öffnen“ gewährt bei lokaler HTTP-Konfiguration direkten administrativen Zugriff auf den Demomandanten. Lass den Port an die Loopback-Adresse gebunden.
3. Starte `docker compose up -d --build` und öffne [ImpactO](http://localhost:5186). Der erste Start legt Tabellen und den Mandanten `verwaltung` an. Die Anmeldung erfolgt mit `ADMIN_EMAIL` und `ADMIN_PASSWORD`. Geänderte Umgebungsvariablen setzen bestehende Passwörter nicht zurück.
4. Über **Team → Mandant anlegen** vergibst du Name, Kürzel und ein eigenes Erstkonto. Melde dich anschließend im jeweiligen Mandanten an. Das Konto-Menü erlaubt den Passwortwechsel. Eine Mandantensperre beendet alle Sitzungen der betroffenen Organisation.

`docker compose down` behält das benannte Datenvolume. Für die Entwicklung mit Node 24 reichen `docker compose up -d db`, `npm ci`, `npm run build` und `npm start`. Optional startet `npm run dev` zusätzlich die Oberfläche auf localhost:5187 mit API-Proxy.

## Optionaler KI-Assistent

Für den App-Container einmalig `IMPACTO_AI_KEY` setzen. Erzeuge 32 zufällige Bytes in Base64, etwa mit `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Sichere den Wert getrennt von der Datenbank und behalte ihn bei Updates bei. Er schützt die persönlichen API-Schlüssel per AES-256-GCM. Geht er verloren, müssen die Betroffenen ihren Schlüssel erneut eingeben.

- **Mein Konto → Einstellungen** verbindet das aktuelle Konto mit OpenAI. Verwende persönliche Konten, da alle Personen mit demselben Login Zugriff auf dessen Chatverlauf und API-Kontingent haben. Trennen löscht Schlüssel und Chats. Bei eingeschränkten Freigaben werden die bisherigen Chats gelöscht.
- Die Automatik lädt vor jeder Frage die Modellliste des Schlüssels und bevorzugt aktuelle GPT-Standardmodelle ab Generation 5, bei gleicher Version Astra. Alternativ ein konkretes Modell festlegen. Die Denktiefe steht zunächst auf Mittel. Verbindungstest und Chat verursachen gegebenenfalls OpenAI-Kosten. Mittwald KI ist als spätere Option gekennzeichnet.
- Nachrichten gehen über die Responses API mit `store: false` an OpenAI. Der Kontext umfasst bis zu vier vorherige Frage-Antwort-Paare und ausgewählte Daten aus der gefilterten Ansicht wie Titel, Einheiten, Status, Fristen, Messwerte und Verknüpfungen. Namen aus den Verantwortlichenfeldern sowie Beschreibungen, Vision und Check-in-Notizen sind separat zuschaltbar. Freitext wird nicht automatisch anonymisiert. Keine Falldaten eingeben.
- Für öffentliche Quellen schlägt die KI einen bearbeitbaren Suchauftrag vor. Erst **Suche freigeben** startet eine separate OpenAI-Websuche mit diesem Auftrag, ohne Chatverlauf oder Zugriff auf den internen MCP-Server. Entferne vorher interne Angaben. Das Modell muss Websuche unterstützen und es können zusätzliche API-Kosten entstehen. Öffne die angeführten Quellen zur Prüfung. Bei einer bestehenden Maßnahme kannst du einen zitierten HTTPS-Link als Anhang auswählen und separat übernehmen. Bei der Dokumentensuche bevorzugt ImpactO direkte PDF-Links. Bleibt die Auswahl uneindeutig, wählst du die Quelle im Entwurf selbst.
- Der interne MCP-Server nutzt einen speicherinternen Transport pro Anfrage. Er bietet ausschließlich Lesezugriffe im aktuellen Berechtigungskontext. Die Oberfläche zeigt verlinkte Quellen, Fortschritt aus den aktuellen Daten und bearbeitbare Entwürfe. Erst **Auswahl übernehmen** speichert die ausgewählten Änderungen gemeinsam mit Rechte- und Versionsprüfung. Ein Entwurf lässt sich nur einmal übernehmen.
- Persönliche Chats mit bis zu 20 Fragen bleiben nach der letzten Frage 14 Tage abrufbar. Die stündliche Bereinigung entfernt abgelaufene Chats aus der Datenbank. Einzelne Chats lassen sich im Verlauf sofort löschen.

## Dateien und Rückfragen

- In einer Maßnahme öffnet **Dateien & Links** die Ablage für PDF, Office-Dokumente, Text, CSV und Bilder bis 10 MB sowie HTTPS-Links. Beim Anlegen und Bearbeiten öffnest du die Ablage über das Plus. Wähle eine Datei aus oder ziehe sie in die Uploadfläche. Du kannst zusätzlich einen Link ergänzen. In den Details kannst du weitere Anhänge hinzufügen, umbenennen, herunterladen oder entfernen. Über den Stift kannst du auch die HTTPS-Adresse eines Links ändern. Über den Papierkorb öffnest du direkt am Symbol die Bestätigung zum Entfernen. Escape und ein Klick außerhalb brechen den Vorgang ab. Die Ablage erbt die Leserechte der Maßnahme. Änderungen brauchen Bearbeitungsrechte und eine aktive Maßnahme. Bis zu 100 Anhänge werden je Maßnahme in PostgreSQL gespeichert. Dateiendung und Format werden geprüft, ein Virenscan ist nicht enthalten.
- Im Assistenten wählst du eine Datei über die Büroklammer aus und beschreibst die gewünschte Zuordnung. OpenAI erfährt, dass eine Datei ausgewählt wurde. Dateiname und Inhalt der gewählten Datei bleiben bis zur Übernahme im Browser und werden dabei nur an ImpactO gesendet. Beim erneuten Öffnen eines gespeicherten Chats ist die Datei erneut auszuwählen. Der Assistent kann auch HTTPS-Links aus der Anfrage oder neue Textdokumente als Entwurf vorbereiten. Prüfe Ziel, Webadresse und Inhalt vor dem Übernehmen.
- Der Chat zeigt Antworttext bereits während der Übertragung. Rückfragen zur letzten Antwort lassen sich direkt im Verlauf beantworten. Quellen und tatsächlich gespeicherte Änderungen sind getrennt aufgeführt.

## Bedienung

**Leitlinie für den Alltag (80/20)**

- **Mein Bereich** öffnet sich nach der Anmeldung. Die persönliche Ansicht enthält eigene und gemeinsam verantwortete Einträge innerhalb des gewählten Zeitraums und der gesetzten Filter. Die Organisation siehst du unter **Übersicht**.
- **Als Nächstes** schlägt einen Schritt vor. Zuerst kommen überfällige Fristen, dann heute und in den nächsten sieben Tagen fällige Einträge. Danach folgen kritische und gefährdete Einträge, offene Entscheidungen und noch ausstehende erste Check-ins. Ohne eingetragene Frist entsteht keine Fälligkeit. Abgeschlossene Einträge bleiben in der Liste sichtbar.
- **Mein Stand** lässt sich nach Status anklicken. Unter **Meine Verantwortung** wechselst du zwischen **Karten** und **Liste**. Deine Auswahl bleibt für dein Konto in diesem Browser gespeichert. Die Reiter grenzen beide Ansichten ein. Der Titel öffnet die Details, der Kartenlink führt zur Strategie.
- **Erstellen → Wirkungsziel** oder **Wirkung → Wirkungsziele → Wirkungsziel erstellen** öffnet das Formular. Ordne ein strategisches Ziel zu, damit der Titel dort als **Angestrebte Wirkung** erscheint. Auf der Strategiekarte kannst du auch die Arbeitsziele aufklappen und unten **+ Wirkungsziel** wählen. Dann ist das strategische Ziel schon ausgewählt. Klappe die gelbe Karte auf, um eine Kennzahl hinzuzufügen.
- **Maßnahmen auf Zielkarten** siehst du in „Mein Bereich“, in der Strategiegalerie und auf der Strategiekarte. Die ersten beiden Titel öffnen die Maßnahme direkt. „Alle anzeigen“ öffnet die vollständige Liste. Direkte Zuordnungen und Verknüpfungen über Arbeits- oder Wirkungsziele zählen je Maßnahme einmal. Die Vorschau berücksichtigt die globalen Filter und deine Leserechte, auch wenn andere Personen verantwortlich sind.
- **Status** lässt sich über die farbige Schaltfläche direkt aktualisieren. Die Änderung erscheint im Versionsverlauf, ohne einen neuen Messwert anzulegen. In Formularen gelten Änderungen erst nach dem Speichern.
- **Ziele zuordnen** geht über das Plus mit Suche nach Titel, Handlungsfeld oder Einheit. Alternativ öffnest du die **Zielpfade**. Verwandte Ziele kannst du einzeln übernehmen. Das Kreuz entfernt nur die Zuordnung.
- **Weitere Angaben** bündelt seltenere Einstellungen wie Berichtszeitraum, Priorität und Wirkungsebene. Die Messmethodik bleibt separat aufklappbar. Zeige bei neuen Funktionen zuerst den nächsten Handlungsschritt und lasse vertiefende Angaben bei Bedarf aufklappen.

- **Organisation** bildet die Struktur unter einer Wurzel ab. Einheiten lassen sich anlegen, umbenennen, verschieben und ohne Verknüpfungen löschen. Eine Verschiebung ändert den Bereich der geerbten Rechte. Unter **Team** verwaltest du Konten, Mitgliedschaften, Sperren und Rollen.
- **Strategie** beginnt mit einem Handlungsfeld und einem strategischen Ziel. Über **Erstellen** ergänzt du ein Arbeitsziel und ein oder mehrere Schlüsselergebnisse. Die Auswahl der verknüpften Ziele erlaubt mehrere Zuordnungen. Jahresziele sind auch in den zugehörigen Quartalen sichtbar.
- **Kennzahlen** können unabhängig von Zielen bestehen. Quantitative Messreihen haben einen Ausgangswert und optional einen Zielwert. Qualitative Indikatoren erhalten Text statt Prozentwerten. Eine Verknüpfung zwischen Kennzahl und Schlüsselergebnis beschreibt den Bezug. Beide haben eigene Messreihen.
- **Check-in** im Detail eines Arbeitsziels, eines Schlüsselergebnisses oder einer Kennzahl dokumentiert die aktuelle Einschätzung. Bei quantitativen Einträgen wird ein Ist-Wert erfasst. Der Verlauf zeigt Zeitpunkt, Person und ältere Versionen. Das Archiv entfernt aus der aktiven Ansicht. Zuerst müssen abhängige Einträge gelöst oder archiviert werden.
- **Übersicht** zeigt Mittelwerte der messbaren Schlüsselergebnisse je Arbeitsziel, dann der messbaren Arbeitsziele. Jeder Mittelwert gewichtet seine Bestandteile gleich. Je Messgröße wird die Veränderung ab Ausgangswert im Verhältnis zum Ziel auf 0 bis 100 Prozent begrenzt. Sinkende Zielwerte sind möglich. Fehlende Messwerte werden ausgelassen. Der Sollverlauf ist eine lineare Orientierung für das Jahr. Die Kurve nutzt den letzten Messstand bis zum jeweiligen Monatsende. Der Strukturbezug und die Statusgruppen zeigen den heutigen Stand. Für die historische Zuordnung stehen die Versionen zur Verfügung.
- **Status** ist eine fachliche Einschätzung. **Zuversicht** bezeichnet die erwartete Zielerreichung. Ein vollständiges Schlüsselergebnis liefert für sich keinen Wirkungsnachweis. Beobachtungen und Annahmen bleiben separat. Die Beispielzahlen der Jugendförderung sind vollständig fiktiv.
- **Strg + K** durchsucht alle aktiven, zugänglichen Einträge. Organisations- und Zeitraumwahl sowie zusätzliche Filter gelten seitenübergreifend für Listen und Auswertungen. **Berichte** bietet eine gefilterte CSV-Tabelle und eine Druckansicht.

### Zuständigkeiten und Profilbilder

Über **+** neben **Verantwortlich** und **Organisationseinheit** fügst du weitere Personen und Sachgebiete hinzu. Das geht beim Erstellen, beim Bearbeiten und direkt im Check-in. Die Auswahl gilt für den gesamten Eintrag. Der Verlauf zeigt frühere Zuordnungen. Mindestens eine Person und eine Einheit müssen bleiben. Die erste Einheit bestimmt wie bisher Zugriff und StatO-Zuordnung. Bei verknüpften StatO-Messungen ist sie fest. Zusätzliche Zuordnungen allein erteilen keine Rechte.

Alle sichtbaren Zuordnungen zählen für Suche, Filter und Berichte. Ein gemeinsames Arbeitsziel erscheint in jeder beteiligten Einheit. Die Gesamtzahl enthält es nur einmal. Unter **Mein Konto → Profilbild ändern** kannst du ein Bild hochladen oder entfernen. Mit Adminrechten kannst du das auch unter **Team** für andere Mitglieder tun. Ohne Bild erscheinen die Initialen.

Im Check-in stehen die verknüpften Ziele, der bisherige Wert und der Zielwert, falls vorhanden. Die Vorschau berechnet den Fortschritt direkt beim Eingeben. Unter **Messverlauf** siehst du bis zu zwölf gespeicherte Werte derselben Maßeinheit.

### Galerie und Wirkungskette

**Strategie → Galerie** zeigt Handlungsfelder oder strategische Ziele. Unter **Bearbeiten** kannst du ein Titelbild und eine Beschreibung hinterlegen. Überschrift, Standardtext, Fett, Kursiv und Aufzählungen sind direkt im Textfeld sichtbar. Ohne eigenen Text dienen verknüpfte Wirkungsziele als Kurzbeschreibung. Strategische Ziele übernehmen standardmäßig das Titelbild des ersten zugeordneten sichtbaren Handlungsfelds.

JPG, PNG und WebP bis 12 MB werden im Browser mittig zugeschnitten und als JPEG gespeichert. Die fünf lokalen Demomotive stammen von Pexels ([Beteiligung](https://www.pexels.com/photo/3184433/), [Bildung](https://www.pexels.com/photo/256417/), [Quartier](https://www.pexels.com/photo/2119713/), [Teilhabe](https://www.pexels.com/photo/296301/), [Zusammenarbeit](https://www.pexels.com/photo/3183150/)).

Optional aktiviert `PEXAFY_API_KEY` in der privaten `.env` die [Pexafy-Suche](https://docs.pexafy.com/quickstart) für Leitung und Personen mit Adminrechten. Nach einer Änderung den App-Dienst mit `docker compose up -d --build app` neu erstellen. Die Suche sendet nur den eingegebenen Suchbegriff und Suchoptionen über den Server an Pexafy. Vorschaubilder und ausgewählte Fotos lädt der Browser direkt von Pexels, Unsplash oder Pixabay. Das gewählte Bild und der Bildnachweis bleiben lokal im Eintrag. Ohne Schlüssel sind Uploads weiterhin möglich.

Unter **Wirkung** und auf der **Wirkungskarte** zeigt jede Farbe eine Ebene. Die rosa Ressourcen-Kachel erscheint nur, wenn passende Einträge vorliegen. Du kannst Kennzahlen oder Schlüsselergebnisse wie eingesetzte Stunden über **Weitere Angaben → Wirkungsebene → Ressourcen (Input)** zuordnen. Blau für Leistungen, Gelb für Veränderungen und Dunkelblau für langfristige Wirkung. Ein Klick zeigt die zugeordneten Einträge der aktuellen Auswahl. Maßnahmen stehen bei den Leistungen, Arbeits- und Wirkungsziele bei Veränderungen, Handlungsfelder und strategische Ziele bei der langfristigen Wirkung. Bei Kennzahlen und Schlüsselergebnissen wählst du die Ebene selbst. Diese Einordnung beschreibt die Planung und liefert keinen Wirkungsnachweis.

## Strategiekarte und Organigramm

Unter **Strategie** steht die gemeinsame Vision über den Handlungsfeldern. Die Administration bearbeitet die Vision. Ein Klick auf eine Karte öffnet die Details. Hinterlegte Bilder erscheinen als weichgezeichneter Hintergrund der Handlungsfelder. Über **Arbeitsziele** öffnest du den Zielstrang direkt unter dem strategischen Ziel. Die übrigen Zweige bleiben auf der Karte und lassen sich über die freie Fläche ins Bild ziehen. Wähle ein Arbeitsziel, um die zugehörigen Maßnahmen und Schlüsselergebnisse aufzuklappen. Das Symbol rechts unten öffnet die Details. Eine gemeinsame Maßnahme erscheint bei jedem zugehörigen Arbeitsziel. Unter **Weitere Maßnahmen** findest du die übrigen Maßnahmen zum strategischen Ziel in der aktuellen Auswahl. Der Fortschritt erklärt die Berechnung, die angestrebte Wirkung zeigt ihre Kennzahlen separat. Profilbilder und Initialen zeigen die Verantwortlichen. Für den Wechsel öffnest du die Arbeitsziele der Nachbarkarte. Über den Pfeil am Ziel, **Ziel einklappen** oder **Esc** schließt du den Zweig wieder. Die Einstellung für reduzierte Bewegung wird berücksichtigt. Das Plus legt einen neuen Eintrag mit vorausgewählter Zuordnung an. Die **Wirkungskarte** stellt die Wirkungsziele und ihre direkt verknüpften Beiträge dar. Das Plus unter einem Wirkungsziel bietet Arbeitsziel, Maßnahme und Kennzahl zur Auswahl. Das Wirkungsziel ist vorausgewählt, bei einem Arbeitsziel auch das eindeutig verknüpfte strategische Ziel. Verbindungen drücken einen fachlichen Zusammenhang aus und belegen keine Kausalität.

Die Seitenleiste bündelt Ziele, Maßnahmen, Kennzahlen, Wirkung und Entscheidungen unter **Listenansichten**. Auf der Strategiekarte ist die Gruppe zunächst eingeklappt. Über das Kartensymbol einer verknüpften Zeile öffnest du den zugehörigen Zielstrang mit denselben Filtern. Bei mehreren Zielpfaden wählst du den gewünschten aus. Das Plus für ein strategisches Ziel erscheint beim Überfahren des Handlungsfelds oder seines Zweigs und bei Tastaturfokus. Auf Touchgeräten bleibt es sichtbar.

Unter **Organisation** kannst du Zweige ein- und ausklappen. Die Liste zeigt die Anzahl der direkten Mitgliedschaften. **VK** blendet Vollzeitkräfte auf den Karten ein oder aus. Die Summe umfasst die eigenen VK und die erfassten Werte der sichtbaren Untereinheiten. Personen mit Adminrechten können per Klick Name, Typ, Kürzel, Zuordnung, Farbe und eigene VK bearbeiten sowie über das Plus Untereinheiten anlegen. Ziehe eine Einheit auf die neue übergeordnete Karte oder wähle sie im Formular aus. Erst beim Speichern zieht der gesamte Zweig um. Dabei können sich die geerbten Rechte ändern. Beide Karten lassen sich verschieben, einpassen und als Liste nutzen.

### Navigation und Termine

Am Desktop kannst du die Seitenleiste über das Symbol neben **Arbeitsbereich** ein- und ausklappen. **Filter** öffnet die Auswahl direkt am Button. Du kannst mehrere Kriterien kombinieren und mit **Anwenden** übernehmen. Escape oder ein Klick außerhalb verwirft die Änderungen. **Zurücksetzen** entfernt alle Filter und behält den gewählten Zeitraum bei.

Browser-Zurück und -Vorwärts funktionieren im aktuellen Arbeitsbereich für Seiten, Listen, Strategieansichten, einzelne Zweige und übereinander geöffnete Detailansichten. Beim Neuladen im selben Tab bleiben die aktuelle Seite, Filter, Unteransichten und geöffnete Eintragsdetails erhalten. Dazu enthält der Browserverlauf die Ansichtseinstellungen und IDs für Arbeitsbereich, Konto und Einträge. Titel, Suchtexte, Chatnachrichten und ungespeicherte Formulareingaben werden dort nicht abgelegt. Beim erneuten Laden prüft ImpactO die verfügbaren Einträge anhand der aktuellen Berechtigungen.

**Frist bis** ist ein optionaler Kalendertag. Nach Ablauf erscheinen offene Einträge unter „Hinweise“. Das ändert ihren fachlichen Status nicht automatisch. Der **Berichtszeitraum** ordnet die Einträge einem Jahr oder Quartal zu. Beide Angaben sind unabhängig, etwa bei einer Jahresauswertung mit Abgabefrist im Januar des Folgejahres.

### OrgadO

**Organisation → Planung mit OrgadO** öffnet für die Administration einen eigenen Planungsbereich. Beim ersten Öffnen wird die aktive Struktur kopiert. Später öffnet sich die zuletzt gespeicherte Planung des Mandanten. „Aktiven Stand kopieren“ holt die in ImpactO geladene Struktur als weitere Variante dazu. Stabsstellen direkt unter der Abteilungsleitung stehen standardmäßig links am Leitungsstrang. Ihre Position lässt sich in beiden Ansichten auf die Sachgebietsreihe umstellen.

1. Lege Varianten an, vergleiche sie, verschiebe Zweige, bearbeite Aufgaben und Personen oder öffne eine OrgadO-Projektdatei. Ein geöffnetes Projekt ersetzt beim Speichern die bisherige Planung mit allen Varianten. Sichere sie bei Bedarf vorher als JSON.
2. **Planung speichern** speichert alle Varianten einschließlich Personen, Quellen, Aufgaben und Notizen für die Administration dieses Mandanten. In der gemeinsam genutzten Demo ausschließlich fiktive Daten verwenden. Das Projekt bleibt vom aktiven Organigramm getrennt.
3. **Übernahme prüfen** vergleicht den gewählten gespeicherten Stand mit der aktiven Struktur. Lose Zweige müssen zuerst angedockt werden. Fehlende Einheiten bleiben im aktiven Aufbau erhalten. Für neue Projektkarten ohne passende ImpactO-ID erfolgt die Zuordnung anhand des Namens unter derselben Leitung.
4. **Aktive Struktur ändern** übernimmt Namen, Hierarchie, Karten, Reihenfolge und VK. Verschiebungen können geerbte Rechte verändern. Personen, Aufgaben, Notizen und Bearbeitungssperren bleiben in der Planung. Bei zwischenzeitlichen Änderungen muss die Vorschau erneuert bzw. das Projekt neu geladen werden.

Die Webintegration basiert auf [OrgadO 0.5.6](https://github.com/Hubertoink/OrgadO/tree/2bbdaabeffef5b9d304d01b6cc9c0290a0d4c708). Der isolierte Editor unter `public/orgado` nutzt den lokalen Strukturcheck. Desktop-Updates, externe KI und Chatverläufe sind ausgenommen.

**Organisation → Aus OrgadO** liest ein Projekt im Format `OrgadO-1` lokal ein. Wähle den Ist-Stand oder eine Variante und ordne deren Wurzel einer bestehenden Einheit zu. ImpactO zeigt vor der Übernahme eine Vorschau. Neue Einheiten erhalten Namen, Hierarchie, Typ, Kürzel, Zuordnung, Farbe und VK aus OrgadO. Bei älteren Importen kannst du dieselbe Datei erneut auswählen und **Darstellung und VK bestehender Einheiten** aktivieren. Dann werden diese Angaben auch bei zugeordneten Karten einschließlich der Zieleinheit ersetzt. Standardmäßig bleiben bestehende Karten unverändert. Personen, Aufgaben, Notizen und Chatverläufe werden herausgefiltert. Gleichnamige Einheiten unter derselben übergeordneten Einheit werden wiederverwendet. Mehrdeutige Zuordnungen oder lose Zweige blockieren den Import. Umbenennungen oder Verschiebungen in OrgadO können beim Folgeimport neue Einheiten ergeben. Der Import löscht und verschiebt keine vorhandenen Einheiten. Geerbte Zugriffsrechte gelten für neue Einheiten.

### StatO

**Kennzahlen → Aus StatO** steht Leitung und Administration für die jeweils berechtigten Einheiten zur Verfügung. Die Datei wird lokal verarbeitet. Nur die ausgewählte Kennzahl mit Quellenangaben wird nach Bestätigung übertragen.

#### Laufende Statistik

1. In der [StatO-Statistik](https://app.stato-okja.de/statistics) eine Einrichtung, den Messzeitraum und ausschließlich durchgeführte Aktivitäten auswählen. Die deutsche Aktivitätenliste ohne Zusatzmerkmale als CSV oder Excel exportieren. Die Datei darf bis zu 2 MB und 20.000 Aktivitäten umfassen. Für XLSX gelten zusätzlich die Begrenzungen beim Entpacken (4 MB XML).
2. In ImpactO die [Beispieldatei](tests/fixtures/stato-testhaus-aktivitaeten-gefiltert-2026-01-01-bis-2026-03-31.csv) oder den eigenen Export auswählen. Einrichtung, Einheit, Messzeitraum und Angebotsart prüfen. Fehlen die Angaben im Dateinamen, schlägt ImpactO den ersten und letzten Aktivitätstag vor. Die normale StatO-Datei enthält keinen Durchführungsstatus. Bei Team-Exporten mit Status werden geplante und ausgefallene Angebote ausgelassen.
3. Besuche, Aktivitäten, Aktivitätsstunden, summierte Öffnungsstunden, Öffnungstage oder Besuche je Öffnungstag auswählen. Die drei Öffnungskennzahlen beziehen sich auf „Offene Tür“. Jeder Tag zählt einmal. Bei den Stunden zählen parallele Angebote mehrfach. Fehlende Zeitangaben verhindern die Stundenübernahme. Besuche enthalten Mehrfachbesuche.
4. Eine neue Kennzahl anlegen oder eine bestehende numerische Kennzahl derselben Einheit und Periode mit passender oder leerer Maßeinheit und Wirkungsebene Output oder ohne Zuordnung verknüpfen. Der Import ersetzt Quelle und Istwert und setzt die Maßeinheit sowie die Wirkungsebene Output. Ziel, Frist und strategische Verknüpfungen bleiben erhalten. Die Verknüpfung kann in der Detailansicht gelöst werden.
5. Für neue Messstände den vollständigen kumulierten Export ab demselben Startdatum einlesen. ImpactO erkennt die Reihe anhand der StatO-Einrichtung, ImpactO-Einheit, Messgröße, Angebotsart, Berichtsperiode und des Beginns. Der Stichtag darf nicht zurückgehen. Bei geänderten Exportfiltern wie Projekten oder Wochentagen lässt sich die Vergleichbarkeit aus der Datei allein nicht prüfen.

#### Jahresziele

Alternativ übernimmt ImpactO ein Jahresziel aus dem unveränderten StatO-Excel-Export (getestet mit 1.27.3). Wähle den Messstand und die ImpactO-Einheit. Die Datei wird im Browser verarbeitet. Prüfe, dass die sichtbaren Bezeichnungen keine personenbezogenen Daten enthalten. Die ausgewählten Angaben werden nach Bestätigung im Mandanten gespeichert. Die mitgelieferte [Testdatei](tests/fixtures/Stato-Jahresziele-2026.xlsx) enthält ausschließlich fiktive Daten.

- Der Import unterstützt volle Kalenderjahre und festgelegte oder abgeschlossene Ziele für Besuche, Anzahl der Aktivitäten und Aktivitätsstunden. Fehlende Werte, Entwürfe, uneindeutige Zeilen und aufgeschlüsselte Besuchsanteile werden ausgelassen. Maximal 2 MB und 1.000 Zielzeilen pro Datei.
- Besuche zählen Teilnahmen einschließlich Mehrfachbesuchen. Die Kennzahl wird als Output eingeordnet. Der Stichtag steht im Check-in, der Zeitpunkt der Übernahme im Verlauf. Die StatO-Vorgabe bleibt im Quellenfeld erhalten. Obergrenzen und Korridore werden dadurch nicht als lineare Zielerreichung ausgegeben.
- Die Zuordnung nutzt Organisation, Zieleinheit, Jahr, Titel, Bezug und Kennzahl. Abweichende Bezeichnungen können neue Reihen erzeugen. Bei identischer Zuordnung zeigt die Vorschau den bisherigen Wert. Ältere Stände, wiederholte Übernahmen und Überschreiben eines Abschlusses sind gesperrt. Die Spalte „Istwert“ bleibt auch bei nachträglichen Änderungen maßgeblich.
- Unter **Bearbeiten** kann die importierte Kennzahl strategischen Zielen zugeordnet werden. Messdaten werden über einen erneuten Import aktualisiert. Der fachliche Status bleibt separat.

#### Geplante Direktverbindung

Der [StatO-Controller](https://github.com/Hubertoink/stato_okja/blob/2e4c5ab30c067919e946e1d16b78014404222e42/backend/src/stats/stats.controller.ts) liefert über `stats/overview` bereits Statistiken nach Einrichtung, Zeitraum und Angebotsart. Die Route verwendet die Nutzersitzung und den Organisationskontext von StatO. Für eine automatische Verbindung sollte die StatO-Administration eine widerrufbare Lesefreigabe pro Einrichtung für ImpactO erteilen. Pro KPI werden Messgröße, Filter, Berechnungsart und Abrufintervall festgelegt. Für tatsächliche Öffnungszeit müsste StatO überlappende Zeitintervalle je Einrichtung und Tag vor dem Summieren vereinigen.
 Ein optionaler, nur lesender Zugang pro freigegebener StatO-Organisation sollte Monatsaggregate und Jahresziele mit stabilen Quell-IDs, Zeitraum, Stichtag und Revision liefern. ImpactO ordnet diese explizit einem Mandanten und einer Organisationseinheit zu. Der Abgleich sollte wiederholbar sein, Abweichungen vor der Übernahme anzeigen und Korrekturen abgeschlossener Ziele zur Prüfung vorlegen. Aktivitätslisten, personenbezogene Besuchsmerkmale, Teamdaten und Freitexte bleiben bei StatO. Die Dateischnittstelle bleibt für getrennt betriebene Installationen verfügbar. Ein automatischer Abgleich ist noch nicht eingerichtet.

## Architektur und Grenzen

React, TypeScript und Material UI bilden den Client. Der modulare Node-Monolith liefert die statische Oberfläche und die JSON-API gemeinsam aus. PostgreSQL 17 speichert die fachlichen Daten. Die Schemaanlage steht in [server/schema.sql](server/schema.sql), die gemeinsamen Regeln in [shared/domain.ts](shared/domain.ts).

| Bereich | Speicherung und Regeln |
| --- | --- |
| Mandanten und Organisation | tenant, org_unit mit Elternschlüssel, account und membership. Zusammengesetzte Fremdschlüssel binden Zuordnungen an denselben Mandanten. |
| Zugriff | Der Server ermittelt die Identität über einen zufälligen Sitzungsschlüssel im HttpOnly-Cookie. Er speichert den Token-Hash, prüft Ablauf, Kontostatus und Rollen. Passwörter werden mit scrypt und individuellem Salt abgeleitet. Schreibanfragen verlangen JSON, einen eigenen Header und bei Browseranfragen den konfigurierten Ursprung. |
| Berechtigungen | Lesen gilt im Teilbaum. Bearbeitung umfasst Arbeitsziele, Schlüsselergebnisse, Maßnahmen und KPIs. Leitung darf zusätzlich Handlungsfelder, strategische Ziele und Entscheidungen pflegen sowie aus StatO importieren. Administration umfasst den gesamten Mandanten. Die umfassendste geerbte Rolle gilt. Übergeordnete Handlungsfelder und strategische Ziele sind als Kontext lesbar. Die Plattformverwaltung verwaltet Mandanten und erhält dadurch keinen Zugriff auf deren Fachansichten. |
| Fachobjekte | item enthält gemeinsame Spalten und validierte JSONB-Fachfelder. link verbindet die typisierten Einträge m:n. checkin hält Messstände einschließlich ihrer Messdefinition, Status und Einschätzung fest. |
| Änderungen | Transaktionen serialisieren Änderungen pro Mandant. Versionsnummern verhindern stilles Überschreiben konkurrierender Bearbeitungen. audit dokumentiert Änderungen, Versionsstände und Strukturwechsel. Historische Berichte sind keine vollständige Rekonstruktion einer früheren Organisation. |

Für Maßnahmen und Entscheidungen stehen verknüpfte Basiseinträge zur Verfügung. Die Wirkungsperspektive ist eine Leseansicht. Die nächsten Phasen umfassen Wirkungsplanung und IOOI-Editor, Wirkungstreppe, gemeinsames Arbeiten über Mandanten hinweg, Reflexions- und Entscheidungsworkflows, Evaluationen und konfigurierbare PDF-/XLSX-Berichte. Direkte mandantenübergreifende Links sind gesperrt. Der MVP lädt den berechtigten Datenbestand in einer Anfrage. Für große Datenmengen sind Pagination und serverseitige Aggregationen einzuplanen.

Das helle Layout nutzt lokal ausgeliefertes Sansation (über Fontsource, inklusive Fett- und Kursivschnitten), Lucide, schmale Konturen und farbige Statusmarkierungen mit Text. Das animierte Living Field beim Login und die Körnung der Akzente verwenden die [MIT-lizenzierten Toolcraft-Komponenten](public/toolcraft-living-field.txt). Die Bewegungspräferenz des Betriebssystems wird berücksichtigt.

## Qualitätssicherung

`npm test` startet HTTP-Integrationstests in einem eigens erzeugten PostgreSQL-Schema. Die Datenbankrolle benötigt dort das Recht zum Anlegen von Schemas. Die Tests prüfen unter anderem Fremdzugriffe, Vererbung, Sperren, Versionskonflikte, fachliche Verknüpfungen und Messhistorie.

Für die Browserprüfung nach `npm run build` Chromium über `npx playwright install chromium` installieren oder `CHROMIUM_PATH` auf eine lokale ausführbare Datei setzen. Dann `node --env-file=.env tests/browser.mjs` ausführen. Die Prüfung verwendet ein isoliertes Schema und Port 5189. Beide Tests ausschließlich mit einer Testdatenbank ausführen.

## Deployment

Der GitHub-Workflow testet Pushes auf main und veröffentlicht das Docker-Image unter dem jeweiligen Commit-Hash in GHCR. Das Deployment ist davon getrennt. Für Mittwald einen eigenen Stack mit persistentem PostgreSQL-Volume und intern erreichbarem DB-Dienst verwenden. Nur den App-Port 5186 über den HTTPS-Ingress freigeben. Den gewünschten Image-Tag nach erfolgreichem Build auswählen und den App-Dienst neu erstellen. Die Datenbank und das Volume bleiben unverändert.

Der App-Dienst benötigt `HOST=0.0.0.0`, `DATABASE_URL`, `APP_ORIGIN` mit exakter HTTPS-Adresse ohne abschließenden Schrägstrich, `ADMIN_EMAIL` und `ADMIN_PASSWORD`. Für eine geschützte Testinstanz vor der ersten Initialisierung zusätzlich `ENABLE_DEMO=true` und ein eigenes starkes `DEMO_PASSWORD` setzen. Unter HTTPS ist die Anmeldung für den Mandanten `demo` mit `demo@impacto.local` passwortpflichtig. Der Server erwartet einen vertrauenswürdigen Proxy vor der App. Zugangsdaten gehören ausschließlich in private Umgebungseinstellungen.

### Backup und Wiederherstellung

Vor Updates und täglich einen PostgreSQL-Dump erzeugen. Das folgende Beispiel nutzt Docker Compose. Für einen gehosteten Dienst die gleichen Datenbankbefehle in dessen DB-Container ausführen und die Datei über den geschützten Verwaltungszugang abholen.

```sh
docker compose exec -T db pg_dump -U impacto -Fc -f /tmp/impacto.dump impacto
docker compose cp db:/tmp/impacto.dump ./impacto.dump
docker compose exec -T db createdb -U impacto impacto_restore_check
docker compose exec -T db pg_restore -U impacto -d impacto_restore_check --exit-on-error /tmp/impacto.dump
docker compose exec -T db psql -U impacto -d impacto_restore_check -c "SELECT count(*) FROM item"
```

Dumps enthalten vertrauliche Daten. Verschlüsselt außerhalb des Stacks aufbewahren, Zugriff begrenzen, Aufbewahrung festlegen und Rücksicherung regelmäßig prüfen. Vor einer Umschaltung auf eine wiederhergestellte Datenbank Sitzungen in der Wiederherstellung verwerfen. Ein automatischer Sicherungszeitplan ist im MVP nicht enthalten. Vor Echtdatenbetrieb sind insbesondere Datenschutz- und Berechtigungsprüfung, Betriebsüberwachung, Backup-Automatisierung und ein Barrierefreiheitstest erforderlich.
