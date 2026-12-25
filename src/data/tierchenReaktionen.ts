// Reine Daten: eigene Reaktionen je Tierart, Schlüssel ist die `id` aus data/tierchen.ts. Sie wechseln
// sich mit den allgemeinen Zeilen dort ab. Pro Liste dürfen es beliebig viele sein.
// Satzteile, die hinter dem Tier stehen ("**Brunhilde** (eine Kellerassel) knabbert ..."). Das Subjekt
// ist mal der Spitzname, mal "Das Tierchen von X", beim Streicheln "Es": deshalb kein "er/sie/sein/ihr"
// fürs Tier, und das Verb steht vorn.
export interface Reaktionen {
    futter: string[];
    streicheln: string[];
}

export const TIERCHEN_REAKTIONEN: Record<string, Reaktionen> = {
    'kellerassel': {
        futter: ['knabbert andächtig an einem feuchten Stück Pappe.'],
        streicheln: ['rollt sich halb ein und hinterlässt einen kleinen feuchten Fleck.'],
    },
    'dachbodenassel': {
        futter: ['verlangt eine Stoffserviette.'],
        streicheln: ['lässt es geschehen, aber nur von Personen mit Altbauwohnung.'],
    },
    'riesenassel': {
        futter: ['futtert sehr langsam und schaut dabei sehr lieb.'],
        streicheln: ['legt sanft vierzehn Beine auf deine Hand.'],
    },
    'assel-trenchcoat': {
        futter: ['bestellt mit tiefer Stimme „ein Erwachsenenmenü, bitte“.'],
        streicheln: ['schwankt bedenklich, die mittlere Assel kichert.'],
    },
    'tausendfuessler': {
        futter: ['lässt vor Freude 999 Schuhe fallen.'],
        streicheln: ['möchte jetzt bitte auch an allen anderen Füßen gekrault werden.'],
    },
    'mistkaefer': {
        futter: ['rollt das Futter zu einer Kugel und präsentiert den Quartalsbericht.'],
        streicheln: ['notiert die Streicheleinheit als Networking.'],
    },
    'motte': {
        futter: ['frisst einen Pullover. Es war deiner.'],
        streicheln: ['flattert nervös ins Dunkle und kommt dann doch zurück.'],
    },
    'gluehwuermchen': {
        futter: ['flackert zweimal und leuchtet dann satt.'],
        streicheln: ['geht an. Geht aus. Geht an.'],
    },
    'spinne': {
        futter: ['wickelt den Happen ordentlich ein, für schlechte Zeiten.'],
        streicheln: ['zittert an allen acht Beinen, hält aber tapfer durch.'],
    },
    'grille': {
        futter: ['zirpt zum Dank. Es ist wieder dieses eine Lied.'],
        streicheln: ['zirpt das Lied diesmal in Moll.'],
    },
    'ameise': {
        futter: ['trägt das Fünfzigfache des Körpergewichts zum Liegestuhl.'],
        streicheln: ['will heute ausdrücklich nichts leisten und genießt es.'],
    },
    'nacktschnecke': {
        futter: ['isst hinter vorgehaltenem Salatblatt.'],
        streicheln: ['wird rot und bittet um ein Handtuch.'],
    },
    'weinbergschnecke': {
        futter: ['bittet zu Tisch, aber Schuhe aus.'],
        streicheln: ['zieht sich kurz zurück und öffnet dann doch die Tür.'],
    },
    'regenwurm': {
        futter: ['verschlingt einen Krümel, als wäre es ein Ritter.'],
        streicheln: ['faucht. Es klingt wie ein sehr leises „Pff“.'],
    },
    'floh': {
        futter: ['fängt den Happen nach dreifachem Salto.'],
        streicheln: ['springt vor Freude an die Decke und klebt dort kurz.'],
    },
    'drachenei': {
        futter: ['wackelt einmal. Das Futter ist weg. Niemand weiß, wie.'],
        streicheln: ['wird warm und rollt dir auf den Schoß.'],
    },
    'gruener-drache': {
        futter: ['grillt den Happen erst durch und verbrennt sich dann die Zunge.'],
        streicheln: ['rülpst eine winzige Flamme und tut ganz unschuldig.'],
    },
    'mechanischer-drache': {
        futter: ['verlangt Maschinenöl, Jahrgang egal.'],
        streicheln: ['rattert zufrieden und verliert dabei eine Schraube.'],
    },
    'drache-hoehenangst': {
        futter: ['frisst nur, was auf dem Boden liegt.'],
        streicheln: ['klammert sich an dein Bein. Das sind 40 Zentimeter über null.'],
    },
    'lindwurm': {
        futter: ['legt sich zum Essen lieber hin.'],
        streicheln: ['ächzt: „Etwas weiter links. Ja. Genau da.“'],
    },
    'dampfdrache': {
        futter: ['dünstet das Gemüse schonend selbst.'],
        streicheln: ['pfeift wie ein Teekessel.'],
    },
    'papierdrache': {
        futter: ['knuspert an einem Origami-Kranich.'],
        streicheln: ['raschelt glücklich und bekommt einen Knick.'],
    },
    'hydra': {
        futter: ['streitet sieben Minuten, welcher Kopf zuerst darf.'],
        streicheln: ['hält dir alle Köpfe gleichzeitig hin. Du hast zu wenig Hände.'],
    },
    'basilisk': {
        futter: ['starrt das Futter nieder. Es war eine Vase.'],
        streicheln: ['blinzelt dich freundlich an. Zum Glück eher in deine Richtung.'],
    },
    'phoenix': {
        futter: ['verkohlt das Futter, aber mit Genehmigung.'],
        streicheln: ['geht vor Glück in Flammen auf. Der Brandschutzbeauftragte seufzt.'],
    },
    'minitroll': {
        futter: ['verlangt Brückenzoll für den Löffel.'],
        streicheln: ['stellt sich auf deinen Fuß und erklärt ihn zur Brücke.'],
    },
    'waldwesen': {
        futter: ['isst alles auf und beschwert sich über jeden Bissen.'],
        streicheln: ['brummt. Es war ein etwas freundlicheres Brummen als sonst.'],
    },
    'goblin': {
        futter: ['stellt dir für das Essen eine Rechnung aus.'],
        streicheln: ['bietet dir zehn Prozent auf die nächste Streicheleinheit.'],
    },
    'oger': {
        futter: ['isst mit den Stricknadeln.'],
        streicheln: ['schenkt dir einen Schal. Er ist elf Meter lang.'],
    },
    'kobold': {
        futter: ['frisst lieber die linke Socke.'],
        streicheln: ['lässt aus Versehen drei deiner Socken fallen.'],
    },
    'waldgeist': {
        futter: ['niest und verteilt das Futter im ganzen Raum.'],
        streicheln: ['löst sich kurz in Pollen auf und niest.'],
    },
    'irrlicht': {
        futter: ['sucht den Napf in der falschen Richtung.'],
        streicheln: ['schwebt glücklich davon und kommt aus der anderen Richtung wieder.'],
    },
    'alraune': {
        futter: ['flüstert: „Mehr Dünger.“'],
        streicheln: ['schreit vor Freude. Ganz, ganz leise.'],
    },
    'pilz': {
        futter: ['behauptet, gegenseitiges Aufessen sei auch eine Lösung.'],
        streicheln: ['stäubt dich mit Sporen ein. Das ist lieb gemeint.'],
    },
    'steingolem': {
        futter: ['zermahlt einen Krümel zu feinem Sand.'],
        streicheln: ['rollt dir gerührt in den Schuh.'],
    },
    'lehmgolem': {
        futter: ['isst nur Trockenfutter.'],
        streicheln: ['hat jetzt deinen Handabdruck und trägt ihn mit Stolz.'],
    },
    'wolpertinger': {
        futter: ['frisst schnell, bevor jemand nach dem Ausweis fragt.'],
        streicheln: ['wackelt mit Ohren, Flügeln und Geweih gleichzeitig.'],
    },
    'greif': {
        futter: ['stürzt sich majestätisch auf ein Leckerli und wedelt dabei.'],
        streicheln: ['kreischt wie ein Adler und wirft sich auf den Rücken.'],
    },
    'einhorn': {
        futter: ['spießt einen Donut auf und isst ihn später.'],
        streicheln: ['lässt vor Freude den Korken knallen.'],
    },
    'zentaur': {
        futter: ['weiß nicht genau, welches Ende jetzt dran ist.'],
        streicheln: ['bedankt sich. Von hinten, vermutlich.'],
    },
    'minotaurus': {
        futter: ['findet den Napf nach nur vierzig Minuten.'],
        streicheln: ['läuft vor Glück im Kreis und fragt dann nach dem Weg.'],
    },
    'yeti': {
        futter: ['bestellt die Suppe extra heiß.'],
        streicheln: ['krabbelt sofort unter deinen Pullover.'],
    },
    'krake': {
        futter: ['räumt dir mit acht Armen die Taschen nach Snacks aus.'],
        streicheln: ['hält Händchen. Alle Händchen.'],
    },
    'seeungeheuer': {
        futter: ['versenkt die Seifenschale und frisst die Gummiente fast mit.'],
        streicheln: ['spritzt das Bad nass und freut sich ungeheuerlich.'],
    },
    'sphinx': {
        futter: ['fragt: „Was war nochmal das mit den vier Beinen?“ und isst weiter.'],
        streicheln: ['schnurrt rätselhaft.'],
    },
    'vampirfledermaus': {
        futter: ['saugt eine Blutorange leer.'],
        streicheln: ['lässt sich kopfüber den Bauch kraulen.'],
    },
    'zombiehamster': {
        futter: ['stopft sich die Backen mit Walnüssen voll. Sie sehen aus wie kleine Hirne.'],
        streicheln: ['verliert kurz ein Ohr und steckt es wieder an.'],
    },
    'skelettdackel': {
        futter: ['frisst den Knochen. Es war der eigene.'],
        streicheln: ['klappert vor Freude mit allen Rippen.'],
    },
    'gespenst': {
        futter: ['sieht zu, wie das Futter einfach durchfällt.'],
        streicheln: ['ruft „Huch!“ und wird dann vor Verlegenheit fast sichtbar.'],
    },
    'mumie': {
        futter: ['wischt sich mit sich selbst den Mund ab.'],
        streicheln: ['verliert vor Rührung eine Lage.'],
    },
    'werwolf': {
        futter: ['heult den Kühlschrank an.'],
        streicheln: ['grunzt, schnarcht und ist schon wieder ein Mops.'],
    },
    'werhamster': {
        futter: ['heult die Nachttischlampe an und frisst dann ein Korn.'],
        streicheln: ['wird ganz kurz sehr gefährlich und dann wieder rund.'],
    },
    'poltergeist': {
        futter: ['wirft den Napf um und spült ihn danach ab.'],
        streicheln: ['lässt vor Freude alle Schränke aufspringen und macht sie leise wieder zu.'],
    },
    'todesfee': {
        futter: ['bittet krächzend um Salbeitee mit Honig.'],
        streicheln: ['haucht ein heiseres, sehr dankbares „aaah“.'],
    },
    'ramius-goldfisch': {
        futter: ['nimmt das Futter und richtet Grüße aus dem Totenreich aus.'],
        streicheln: ['blubbert: „Sag Ramius nicht, wo ich bin.“'],
    },
    'huhn': {
        futter: ['pickt die Körner zu einer Weltkarte und markiert Ziele.'],
        streicheln: ['gackert finster. Du bist jetzt Teil des Plans.'],
    },
    'ente': {
        futter: ['erklärt dir, dass man das Futter anders reicht.'],
        streicheln: ['quakt: „Geht doch. Beim nächsten Mal mit Gefühl.“'],
    },
    'gans': {
        futter: ['frisst dein Essen und schaut dir dabei in die Augen.'],
        streicheln: ['zischt. Das war der freundliche Ton.'],
    },
    'taube': {
        futter: ['doziert über Brotkrumen im Wandel der Zeit.'],
        streicheln: ['gurrt eine Fußnote.'],
    },
    'eule': {
        futter: ['isst zu Abend, es ist ja auch schon halb fünf.'],
        streicheln: ['gähnt, dreht den Kopf einmal herum und schläft ein.'],
    },
    'pinguin': {
        futter: ['nimmt ein Häppchen vom Silbertablett.'],
        streicheln: ['rückt die Fliege zurecht und verbeugt sich.'],
    },
    'papagei': {
        futter: ['krächzt: „Das ist das Billigfutter!“'],
        streicheln: ['krächzt laut, was du gestern Abend gegoogelt hast.'],
    },
    'igel': {
        futter: ['spießt sich Vorräte auf den Rücken.'],
        streicheln: ['strahlt. Du blutest ein bisschen.'],
    },
    'maulwurf': {
        futter: ['fragt, was das ist, und isst es dann trotzdem.'],
        streicheln: ['lässt die Brille auf und lächelt cool in die falsche Richtung.'],
    },
    'waschbaer': {
        futter: ['wäscht das Futter, dann den Napf, dann dein Portemonnaie.'],
        streicheln: ['hält deine Hand. Deine Uhr ist weg.'],
    },
    'faultier': {
        futter: ['fängt jetzt an zu kauen und ist übermorgen fertig.'],
        streicheln: ['lächelt. Es dauert etwa eine Stunde, bis man es sieht.'],
    },
    'capybara': {
        futter: ['teilt das Futter mit allen, die zufällig vorbeikommen.'],
        streicheln: ['hat nichts dagegen. Hatte es noch nie.'],
    },
    'otter': {
        futter: ['knackt eine Muschel auf dem Bauch.'],
        streicheln: ['zeigt dir den Lieblingsstein. Das ist eine große Ehre.'],
    },
    'ziege': {
        futter: ['frisst das Futter, den Napf und das Ende dieses Satz'],
        streicheln: ['stupst dich um. Das ist Zuneigung.'],
    },
    'schaf': {
        futter: ['zählt die Körner und schläft bei sieben ein.'],
        streicheln: ['sagt „Mäh“ und ist beim „äh“ schon weggenickt.'],
    },
    'kuh': {
        futter: ['käut das Thema nochmal in Ruhe wieder.'],
        streicheln: ['wiehert. Es ist nicht überzeugend, aber wir sagen nichts.'],
    },
    'esel': {
        futter: ['überzeugt dich in drei Punkten von einer zweiten Portion.'],
        streicheln: ['bleibt stehen und argumentiert für mehr davon.'],
    },
    'katze': {
        futter: ['schaut erst das Futter an, dann dich, dann wieder das Futter.'],
        streicheln: ['genießt es exakt vier Sekunden und beißt dann.'],
    },
    'mops': {
        futter: ['speist auf einem Kissen mit Wappen.'],
        streicheln: ['grunzt gnädig und erhebt dich in den Ritterstand.'],
    },
    'ratte': {
        futter: ['schmeckt ab und verlangt frischen Thymian.'],
        streicheln: ['zieht dich an den Haaren Richtung Herd.'],
    },
    'frosch': {
        futter: ['schnappt sich eine Fliege und betont, dass das nichts Royales war.'],
        streicheln: ['stellt klar: streicheln ja, küssen nein.'],
    },
    'axolotl': {
        futter: ['lächelt das Futter an. Und danach die leere Stelle.'],
        streicheln: ['lächelt. Wie vorher. Wie immer.'],
    },
    'schildkroete': {
        futter: ['fährt mit quietschenden Reifen am Napf vor.'],
        streicheln: ['gibt Gas und ist nach zehn Minuten eine Handbreit weiter.'],
    },
    'chamaeleon': {
        futter: ['hat vermutlich gefressen. Das Futter ist jedenfalls weg.'],
        streicheln: ['ist jetzt entweder sehr glücklich oder ein Sofakissen.'],
    },
    'kugelfisch': {
        futter: ['bläht sich auf, weil das Futter falsch geguckt hat.'],
        streicheln: ['macht „pffff“ und wird langsam wieder kleiner.'],
    },
    'stein': {
        futter: ['hat das Futter nicht angerührt, wirkt aber zufrieden.'],
        streicheln: ['bleibt ganz ruhig liegen. So sieht Vertrauen aus.'],
    },
    'wollmaus': {
        futter: ['verleibt sich einen Krümel und zwei Haare ein.'],
        streicheln: ['ist jetzt etwas größer als vorher.'],
    },
    'socke': {
        futter: ['kaut Fussel und denkt an früher, als man noch zu zweit war.'],
        streicheln: ['schmiegt sich an deinen Fuß. Alte Gewohnheit.'],
    },
    'mimic': {
        futter: ['wartet, bis du die Brotdose öffnest, und nimmt dann das Brot.'],
        streicheln: ['klappert freundlich mit dem Deckel. Finger weg vom Scharnier.'],
    },
    'toastbrot': {
        futter: ['isst Butter und murmelt dabei rückwärts auf Latein.'],
        streicheln: ['krümelt dir einen kleinen Fluch auf den Ärmel.'],
    },
    'kartoffel': {
        futter: ['beobachtet dich beim Füttern. Mit allen Augen.'],
        streicheln: ['blinzelt. Du bist dir ziemlich sicher, dass es geblinzelt hat.'],
    },
    'sauerteig': {
        futter: ['blubbert, geht auf und hebt den Deckel an.'],
        streicheln: ['klebt jetzt an dir. Emotional und auch sonst.'],
    },
    'kaese': {
        futter: ['läuft dem Cracker entgegen.'],
        streicheln: ['duftet vor Freude. Alle verlassen den Raum.'],
    },
    'gurke': {
        futter: ['verteidigt den Napf heldenhaft gegen eine Tomate.'],
        streicheln: ['wirft sich schützend vor dich. Da war eine Salatschüssel.'],
    },
    'kaktus': {
        futter: ['trinkt ein Schlückchen, das reicht jetzt bis Ostern.'],
        streicheln: ['umarmt dich. Aua. Aber schön.'],
    },
    'schleim': {
        futter: ['löst das Futter auf und sagt danke.'],
        streicheln: ['wabbelt höflich und reicht dir ein Taschentuch.'],
    },
    'staubsauger': {
        futter: ['saugt den Napf mit ein.'],
        streicheln: ['brummt, rammt liebevoll deinen Knöchel und dreht um.'],
    },
    'pingpongball': {
        futter: ['zuckt zusammen, als der Löffel näher kommt.'],
        streicheln: ['entspannt sich langsam. Hier gibt es keinen Schläger. Alles gut.'],
    },
    'gartenzwerg': {
        futter: ['isst hastig und fragt, ob die Luft rein ist.'],
        streicheln: ['stellt sich vor Schreck ganz starr. Alte Berufskrankheit.'],
    },
    'besen': {
        futter: ['kehrt die Krümel zusammen und isst sie vom Boden.'],
        streicheln: ['hebt zwei Zentimeter ab und will sofort wieder runter.'],
    },
    'teekanne': {
        futter: ['klappert. Aus der Tülle sagt jemand „Danke“.'],
        streicheln: ['wird warm, und drinnen summt etwas.'],
    },
    'regenschirm': {
        futter: ['schnappt einmal auf und wieder zu.'],
        streicheln: ['spannt sich auf, obwohl wir drinnen sind.'],
    },
    'wolke': {
        futter: ['frisst etwas Luftfeuchtigkeit und grummelt.'],
        streicheln: ['regnet dir ein kleines bisschen auf die Hand.'],
    },
    'schatten': {
        futter: ['frisst den Schatten des Futters.'],
        streicheln: ['schmiegt sich an deinen Schatten. Der wirkt überrascht.'],
    },
    'unbekannt': {
        futter: ['hat gefressen, aber niemand konnte erkennen, womit.'],
        streicheln: ['macht ein Geräusch, das es so noch nicht gab.'],
    },
    'mauerassel': {
        futter: ['isst nur noch Gerichte aus fernen Ländern.'],
        streicheln: ['zeigt dir Urlaubsbilder von einer anderen Mauer.'],
    },
    'rollassel': {
        futter: ['lässt sich das Futter in die Ritze schieben.'],
        streicheln: ['rollt einmal glücklich durchs Zimmer.'],
    },
    'kugelassel': {
        futter: ['erklärt, Gürteltiere äßen das eben so.'],
        streicheln: ['rollt sich ein und wartet auf Applaus.'],
    },
    'marienkaefer': {
        futter: ['sucht im Napf nach dem fehlenden Punkt.'],
        streicheln: ['lässt sich mit Filzstift einen Punkt malen und strahlt.'],
    },
    'hirschkaefer': {
        futter: ['verkeilt sich im Napf und isst trotzdem weiter.'],
        streicheln: ['röhrt winzig klein.'],
    },
    'maikaefer': {
        futter: ['fragt, ob das Frühstück oder schon Weihnachten ist.'],
        streicheln: ['murmelt „noch fünf Monate“ und dreht sich um.'],
    },
    'borkenkaefer': {
        futter: ['niest bei jedem Bissen Sägespäne.'],
        streicheln: ['kratzt sich und bittet um etwas aus Kunststoff.'],
    },
    'hummel': {
        futter: ['geht den ganzen Weg zum Napf zu Fuß.'],
        streicheln: ['brummt so tief, dass der Tisch mitbrummt.'],
    },
    'biene': {
        futter: ['isst fremden Honig, der Streik geht weiter.'],
        streicheln: ['legt kurz das Protestschild ab.'],
    },
    'wespe': {
        futter: ['setzt sich auf deinen Kuchen und will nur reden.'],
        streicheln: ['lobt deine Gesprächsbereitschaft. Der Stachel bleibt drin.'],
    },
    'eintagsfliege': {
        futter: ['legt einen Teil fürs nächste Geschäftsjahr zurück.'],
        streicheln: ['trägt dich für 2031 nochmal ein.'],
    },
    'stubenfliege': {
        futter: ['findet das Futter sofort, das Fenster weiterhin nicht.'],
        streicheln: ['fliegt vor Freude dreimal gegen die Scheibe.'],
    },
    'muecke': {
        futter: ['schlürft Tomatensaft mit Salz und Pfeffer.'],
        streicheln: ['summt dir ins Ohr. Um drei Uhr nachts.'],
    },
    'heuschrecke': {
        futter: ['frisst im Sitzen, wegen der Knie.'],
        streicheln: ['hüpft fast. Es knackt. Es setzt sich wieder.'],
    },
    'gottesanbeterin': {
        futter: ['spricht vor dem Essen ein zögerliches Tischgebet.'],
        streicheln: ['legt die Hände zusammen und stellt große Fragen.'],
    },
    'ohrwurm': {
        futter: ['summt beim Essen. Du jetzt auch.'],
        streicheln: ['bedankt sich mit einem Refrain, den du bis Dienstag behältst.'],
    },
    'skorpion': {
        futter: ['piekst das Futter. Es macht „fump“.'],
        streicheln: ['piekst dich liebevoll mit dem Schaumstoff.'],
    },
    'raupe': {
        futter: ['frisst sich durch ein Blatt, einen Apfel und die Speisekarte.'],
        streicheln: ['bleibt genau so, wie es ist, und findet das gut.'],
    },
    'schmetterling': {
        futter: ['bekommt vor Aufregung kaum etwas runter.'],
        streicheln: ['flattert innen und außen.'],
    },
    'zecke': {
        futter: ['lässt das Futter liegen und bleibt bei dir.'],
        streicheln: ['lässt dich nicht mehr los. Wirklich nicht.'],
    },
    'silberfisch': {
        futter: ['huscht mit dem Krümel aufs Treppchen.'],
        streicheln: ['freut sich über den dritten Platz in deinem Herzen.'],
    },
    'wasserlaeufer': {
        futter: ['paddelt sicherheitshalber am Napfrand entlang.'],
        streicheln: ['quietscht, das sind die Schwimmflügel.'],
    },
    'blattlaus': {
        futter: ['lässt sich das Essen von sechs Ameisen reichen.'],
        streicheln: ['winkt das Personal kurz hinaus und genießt.'],
    },
    'buecherwurm': {
        futter: ['frisst den Klappentext und kennt jetzt angeblich das ganze Buch.'],
        streicheln: ['empfiehlt dir ein Buch, das es selbst nicht gelesen hat.'],
    },
    'holzwurm': {
        futter: ['beißt ins Regal und bereut es.'],
        streicheln: ['schaut sehnsüchtig auf dein Parkett.'],
    },
    'karpfen': {
        futter: ['erzählt beim Essen vom großen Teich von 1987.'],
        streicheln: ['blickt in die Ferne und nickt schwer.'],
    },
    'hering': {
        futter: ['hält beim Essen die Zeltplane fest.'],
        streicheln: ['fragt, wann wir endlich losfahren.'],
    },
    'forelle': {
        futter: ['will erst nicht, dann doch, dann etwas anderes.'],
        streicheln: ['findet es schön. Nein, doof. Nein, schön.'],
    },
    'hecht': {
        futter: ['knabbert am Rucola und schaut gefährlich dabei.'],
        streicheln: ['zeigt alle 700 Zähne. Es ist ein Lächeln.'],
    },
    'aal': {
        futter: ['erklärt ausführlich, warum der Napf leer ist.'],
        streicheln: ['flutscht dir dreimal durch die Hände.'],
    },
    'zitteraal': {
        futter: ['möchte das Essen bitte aufgewärmt.'],
        streicheln: ['zittert. Du bekommst ganz leicht eine gewischt.'],
    },
    'clownfisch': {
        futter: ['erklärt, dass am Essen nichts komisch ist.'],
        streicheln: ['verzieht keine Miene.'],
    },
    'schwertfisch': {
        futter: ['filetiert den Happen fachgerecht.'],
        streicheln: ['salutiert. Geh lieber einen Schritt zurück.'],
    },
    'hammerhai': {
        futter: ['haut das Futter erst einmal fest.'],
        streicheln: ['stolpert vor Freude, obwohl es schwimmt.'],
    },
    'blahaj': {
        futter: ['isst einen Hotdog für einen Euro.'],
        streicheln: ['lässt sich fest drücken. Es fehlt nur noch der Inbusschlüssel.'],
    },
    'wal': {
        futter: ['filtert einen halben Teelöffel Krill.'],
        streicheln: ['singt ein sehr langes, sehr tiefes Lied in Zimmerlautstärke.'],
    },
    'delfin': {
        futter: ['springt durch einen Reifen. Da war gar kein Reifen.'],
        streicheln: ['schnattert und wartet auf die Punktrichter.'],
    },
    'seepferdchen': {
        futter: ['taucht nach dem Futterring und bricht nach der Hälfte ab.'],
        streicheln: ['hält sich mit dem Schwänzchen am Beckenrand fest.'],
    },
    'seestern': {
        futter: ['isst nur, was im Vertrag steht.'],
        streicheln: ['gibt dir ein Autogramm. Fünfzackig.'],
    },
    'seeigel': {
        futter: ['sagt, Kaviar sei ein heikles Thema.'],
        streicheln: ['fühlt sich endlich verstanden. Du brauchst eine Pinzette.'],
    },
    'qualle': {
        futter: ['steht beim Essen gerade. Aus Prinzip.'],
        streicheln: ['wabbelt entschlossen.'],
    },
    'krabbe': {
        futter: ['kommt auf Umwegen zum Essen.'],
        streicheln: ['kneift dich seitlich. Eigentlich ist das ein Händedruck.'],
    },
    'hummer': {
        futter: ['prüft, ob der Napf auch wirklich kein Topf ist.'],
        streicheln: ['beruhigt sich, solange niemand Wasser aufsetzt.'],
    },
    'einsiedlerkrebs': {
        futter: ['isst allein, Zutritt nur nach Voranmeldung.'],
        streicheln: ['macht den Dosendeckel einen Spalt auf.'],
    },
    'garnele': {
        futter: ['verlangt einen Proteinshake.'],
        streicheln: ['spannt den Bizeps an. Aua.'],
    },
    'auster': {
        futter: ['nimmt es an, verrät aber nicht, ob es schmeckt.'],
        streicheln: ['öffnet sich einen Millimeter. Das ist historisch.'],
    },
    'tintenfisch': {
        futter: ['skizziert das Menü und radiert die Beilage weg.'],
        streicheln: ['zeichnet ein Herz. Falls nötig, lässt es sich korrigieren.'],
    },
    'kaulquappe': {
        futter: ['fragt, ob davon endlich Beine wachsen.'],
        streicheln: ['zappelt: „Wenn ich groß bin, werde ich Drache!“'],
    },
    'molch': {
        futter: ['frühstückt ausgiebig im Bademantel.'],
        streicheln: ['bindet den Gürtel neu und bestellt noch einen Aufguss.'],
    },
    'kroete': {
        futter: ['schluckt alles, ohne zu klagen.'],
        streicheln: ['quakt einmal tief und bläht sich stolz auf.'],
    },
    'hahn': {
        futter: ['frühstückt gegen Mittag.'],
        streicheln: ['kräht ein halbherziges „Kikeri…“ und legt sich wieder hin.'],
    },
    'kueken': {
        futter: ['sagt „Piep“. Die Gläser im Schrank vibrieren.'],
        streicheln: ['brummt im tiefsten Bass „Danke, Schatz“.'],
    },
    'truthahn': {
        futter: ['fragt, für welchen Anlass hier gemästet wird.'],
        streicheln: ['entspannt sich, blättert aber noch kurz im Kalender.'],
    },
    'pfau': {
        futter: ['sagt, so viel Aufwand wäre doch nicht nötig gewesen.'],
        streicheln: ['schlägt ein winziges Rad und entschuldigt sich dafür.'],
    },
    'schwan': {
        futter: ['isst mit gesenktem Blick.'],
        streicheln: ['fragt leise: „Findest du wirklich?“'],
    },
    'storch': {
        futter: ['klappert mit dem leeren Auftragsbuch und isst erstmal.'],
        streicheln: ['klappert Beifall.'],
    },
    'flamingo': {
        futter: ['isst Garnelen, für den Teint.'],
        streicheln: ['hebt ein Bein. Überlegt. Stellt es wieder ab.'],
    },
    'strauss': {
        futter: ['steckt den Kopf tief in den Napf.'],
        streicheln: ['steckt den Kopf in dein Sofakissen und bleibt da.'],
    },
    'emu': {
        futter: ['erobert den Napf strategisch.'],
        streicheln: ['nimmt deine Kapitulation an.'],
    },
    'geier': {
        futter: ['kreist über dem Salat.'],
        streicheln: ['legt dir freundlich einen kahlen Kopf auf die Schulter.'],
    },
    'adler': {
        futter: ['erspäht den Napf aus zwei Kilometern und läuft dann dagegen.'],
        streicheln: ['putzt die Brille und schaut dich gerührt an.'],
    },
    'falke': {
        futter: ['steigt zum Essen in den dritten Stock.'],
        streicheln: ['landet auf deinem Arm. Über die Treppe.'],
    },
    'rabe': {
        futter: ['krächzt „Nimmermehr“ und nimmt eine zweite Portion.'],
        streicheln: ['krächzt „Vielleicht“. Das ist viel.'],
    },
    'elster': {
        futter: ['nimmt den Löffel mit, gegen Quittung.'],
        streicheln: ['schenkt dir etwas Glänzendes. Es ist dein Schlüssel.'],
    },
    'kraehe': {
        futter: ['trägt die Portionsgröße ins Buch ein.'],
        streicheln: ['streicht einen alten Eintrag über dich durch.'],
    },
    'spatz': {
        futter: ['bestellt Körner und fragt sich, ob das schon alles war.'],
        streicheln: ['überlegt, sich ein Motorrad zu kaufen.'],
    },
    'meise': {
        futter: ['pickt am Knödel und zieht endgültig bei dir ein.'],
        streicheln: ['piept. Außer dir hört es vermutlich niemand.'],
    },
    'specht': {
        futter: ['klopft das Futter weich und fasst sich dann an die Stirn.'],
        streicheln: ['bittet um sanftes Kraulen und völlige Ruhe.'],
    },
    'kuckuck': {
        futter: ['isst aus dem eigenen Napf und zeigt stolz den Vertrag.'],
        streicheln: ['ruft einmal. Es ist ein Uhr.'],
    },
    'kolibri': {
        futter: ['fragt 80-mal pro Sekunde, ob da Koffein drin ist.'],
        streicheln: ['hält still. Für einen Kolibri jedenfalls.'],
    },
    'moewe': {
        futter: ['lässt das Futter liegen und fixiert deine Pommes.'],
        streicheln: ['kreischt „MEINS!“ und meint damit dich.'],
    },
    'dackel': {
        futter: ['nimmt Anlauf und rutscht am Napf vorbei.'],
        streicheln: ['wedelt vorne los, hinten kommt es etwas später an.'],
    },
    'pudel': {
        futter: ['frisst nur das Äußere und schweigt über den Rest.'],
        streicheln: ['schaut bedeutungsvoll und sagt nichts.'],
    },
    'windhund': {
        futter: ['schlendert zum Napf.'],
        streicheln: ['lehnt sich an dich und bleibt einfach so stehen.'],
    },
    'bernhardiner': {
        futter: ['bittet um Futter und einen Schluck fürs Fässchen.'],
        streicheln: ['rettet dich. Wovor, ist noch unklar.'],
    },
    'wolf': {
        futter: ['isst wie ein Wolf. Wie auch sonst.'],
        streicheln: ['zieht den Reißverschluss auf. Darunter ist auch Wolf.'],
    },
    'fuchs': {
        futter: ['sucht das Futter hinter deinem Rücken. Schon wieder.'],
        streicheln: ['fällt auf „Wo ist die Nase?“ herein und ist entsetzt.'],
    },
    'dachs': {
        futter: ['frisst und knurrt: „Erst Kaffee.“'],
        streicheln: ['duldet es. Vor zehn Uhr ist das ein großes Kompliment.'],
    },
    'baer': {
        futter: ['frisst den ganzen Honig und schläft im Topf ein.'],
        streicheln: ['brummt „noch fünf Wochen“ und zieht die Decke hoch.'],
    },
    'eisbaer': {
        futter: ['möchte das Eis bitte überbacken.'],
        streicheln: ['dreht dich um und prüft, ob du auch eine Heizstufe drei hast.'],
    },
    'panda': {
        futter: ['kaut Bambus bis zum Feierabend, also noch vier Minuten.'],
        streicheln: ['rollt vom Stuhl und meldet sich ab.'],
    },
    'koala': {
        futter: ['frisst Eukalyptus und lässt dich dabei nicht los.'],
        streicheln: ['klettert an dir hoch und schläft oben ein.'],
    },
    'kaenguru': {
        futter: ['steckt das Futter in den Beutel. Da liegt auch dein Ladekabel.'],
        streicheln: ['boxt dich freundschaftlich und gibt dir eine fremde Brille.'],
    },
    'wombat': {
        futter: ['stapelt das Ergebnis später ordentlich.'],
        streicheln: ['lacht eckig.'],
    },
    'schnabeltier': {
        futter: ['legt nach dem Essen ein Ei und ist selbst überrascht.'],
        streicheln: ['quakt, bellt und schnurrt, zur Sicherheit.'],
    },
    'ameisenbaer': {
        futter: ['entschuldigt sich bei den Freunden und nimmt Müsli.'],
        streicheln: ['stellt dir 4000 gute Freunde vor.'],
    },
    'guerteltier': {
        futter: ['lockert nach dem Essen die Hosenträger.'],
        streicheln: ['lässt die Hosenträger schnalzen.'],
    },
    'stinktier': {
        futter: ['findet, dass Trüffel zu dick aufträgt.'],
        streicheln: ['sprüht dich ein. Es ist Eau de Parfum und war teuer.'],
    },
    'erdmaennchen': {
        futter: ['isst im Stehen und behält den Horizont im Blick.'],
        streicheln: ['meldet: „Streicheleinheit auf zwölf Uhr!“'],
    },
    'nacktmull': {
        futter: ['kleckert auf den Rollkragen.'],
        streicheln: ['diskutiert mit dir über französisches Kino.'],
    },
    'hamster': {
        futter: ['hamstert, aber steuerlich absetzbar.'],
        streicheln: ['bucht es unter Betriebsausgaben.'],
    },
    'meerschweinchen': {
        futter: ['quiekt nach Gurke und Meeresrauschen.'],
        streicheln: ['fragt, ob es am Strand auch so schön ist.'],
    },
    'maus': {
        futter: ['klickt zweimal auf den Käse.'],
        streicheln: ['markiert dich und zieht dich näher.'],
    },
    'eichhoernchen': {
        futter: ['vergräbt die Nuss und vergisst sofort, wo.'],
        streicheln: ['freut sich, als hätte es dich gerade wiedergefunden.'],
    },
    'siebenschlaefer': {
        futter: ['frisst im Halbschlaf und beantragt den neunten Monat.'],
        streicheln: ['schnarcht siebenfach.'],
    },
    'biber': {
        futter: ['nagt am Tischbein. Das war tragend.'],
        streicheln: ['klatscht mit der Kelle und beginnt einen Anbau.'],
    },
    'hase': {
        futter: ['weiß nicht, wo das Futter hin ist. Wirklich nicht.'],
        streicheln: ['kennt dich angeblich nicht, kuschelt aber weiter.'],
    },
    'osterhase': {
        futter: ['versteckt das Futter aus purer Langeweile.'],
        streicheln: ['malt dir ein Ei an. Bis Ostern ist ja noch Zeit.'],
    },
    'reh': {
        futter: ['erstarrt vor dem Napf, frisst dann aber doch.'],
        streicheln: ['schaltet auf Abblendlicht.'],
    },
    'elch': {
        futter: ['steckt draußen fest und lässt sich durchs Fenster füttern.'],
        streicheln: ['räumt beim Kuscheln versehentlich das Regal ab.'],
    },
    'rentier': {
        futter: ['rechnet aus, dass sich der Happen lohnt.'],
        streicheln: ['verbucht die Zuneigung mit vier Prozent Rendite.'],
    },
    'wildschwein': {
        futter: ['pflügt erst den Teppich um.'],
        streicheln: ['grunzt und schaut unauffällig zum Nachbarbeet.'],
    },
    'hausschwein': {
        futter: ['frisst alles und stundet dir dafür das Glück.'],
        streicheln: ['zahlt eine kleine Rate Glück zurück.'],
    },
    'pony': {
        futter: ['schüttelt den Pony aus dem Napf.'],
        streicheln: ['pustet sich die Haare aus den Augen. Da sind ja Augen!'],
    },
    'lama': {
        futter: ['spuckt den Kern in einen Eimer. Volltreffer.'],
        streicheln: ['zielt, überlegt und verzichtet. Das ist Liebe.'],
    },
    'alpaka': {
        futter: ['kaut mit perfekt sitzender Föhnwelle.'],
        streicheln: ['erlaubt es, aber nicht die Frisur.'],
    },
    'kamel': {
        futter: ['trinkt den Napf, die Gießkanne und die Vase leer.'],
        streicheln: ['lehnt beide Höcker an dich.'],
    },
    'giraffe': {
        futter: ['bittet, den Napf auf den Schrank zu stellen.'],
        streicheln: ['seufzt: „Die nächsten zwei Meter bitte auch noch.“'],
    },
    'elefant': {
        futter: ['bedankt sich für das Futter. Welches Futter?'],
        streicheln: ['umarmt dich mit dem Rüssel und fragt, wer du bist.'],
    },
    'nashorn': {
        futter: ['fragt, ob das eine Anspielung aufs Gewicht ist.'],
        streicheln: ['weint ein bisschen. Vor Glück, nicht nachfragen.'],
    },
    'nilpferd': {
        futter: ['isst eine Melone am Stück und knickst.'],
        streicheln: ['dreht eine Pirouette. Das Geschirr hüpft mit.'],
    },
    'loewe': {
        futter: ['frisst mit Haarnetz.'],
        streicheln: ['brüllt, aber nur wegen des Wirbels am Hinterkopf.'],
    },
    'tiger': {
        futter: ['frisst im Liegen, es ist schließlich Arbeitszeit.'],
        streicheln: ['bleibt flach liegen. Absolute Professionalität.'],
    },
    'gepard': {
        futter: ['rennt zum Napf und braucht erst einmal eine Pause.'],
        streicheln: ['keucht glücklich und hält sich die Seite.'],
    },
    'hyaene': {
        futter: ['fragt, was an „guten Appetit“ jetzt lustig war.'],
        streicheln: ['lacht drei Minuten zu spät.'],
    },
    'affe': {
        futter: ['tippt: „Sein oder nicht sein, das ist hier die Banane.“'],
        streicheln: ['laust dich und liest dir den zweiten Akt vor.'],
    },
    'krokodil': {
        futter: ['isst nur Weiches, wegen der Spange.'],
        streicheln: ['strahlt metallisch.'],
    },
    'alligator': {
        futter: ['frisst und fragt, ob du den Unterschied jetzt kennst.'],
        streicheln: ['freut sich, weil du „Alligator“ gesagt hast.'],
    },
    'blindschleiche': {
        futter: ['erkennt schon von Weitem, dass der Keks Rosinen hat.'],
        streicheln: ['zwinkert dir scharf zu.'],
    },
    'boa': {
        futter: ['drückt erst das Futter und dann den Napf.'],
        streicheln: ['umarmt dich. Und umarmt dich. Und umarmt dich.'],
    },
    'klapperschlange': {
        futter: ['bittet zum Essen zwei AAA-Batterien dazu.'],
        streicheln: ['sagt mangels Batterien einfach „klapper klapper“.'],
    },
    'kobra': {
        futter: ['isst nur bei völliger Stille.'],
        streicheln: ['wiegt sich ganz ohne Musik. So ist es besser.'],
    },
    'gecko': {
        futter: ['frisst kopfüber und fällt dann ins Essen.'],
        streicheln: ['haftet an dir. Etwa drei Sekunden lang.'],
    },
    'leguan': {
        futter: ['lässt sich das Essen an die Heizung bringen.'],
        streicheln: ['öffnet ein Auge. Mehr ist bei der Temperatur nicht drin.'],
    },
    'dinosaurier': {
        futter: ['fragt beim Essen, wo eigentlich die anderen sind.'],
        streicheln: ['brüllt fröhlich. Sag bitte nichts vom Kometen.'],
    },
    'trex': {
        futter: ['kommt nicht ganz an den Napf heran.'],
        streicheln: ['versucht zu klatschen. Es ist der Wille, der zählt.'],
    },
    'zyklop': {
        futter: ['hat ein Auge auf den Nachtisch geworfen. Das Auge.'],
        streicheln: ['zwinkert. Oder blinzelt. Man weiß es nie.'],
    },
    'medusa': {
        futter: ['füttert erst einmal die Frisur.'],
        streicheln: ['schaut höflich weg, während die Schlangen kuscheln.'],
    },
    'harpyie': {
        futter: ['singt das Tischgebet eine Oktave zu hoch.'],
        streicheln: ['hält ein hohes C. Das Fenster hält es nicht.'],
    },
    'gargoyle': {
        futter: ['tropft in den Napf.'],
        streicheln: ['gurgelt glücklich und macht dir die Schuhe nass.'],
    },
    'chimaere': {
        futter: ['will Fisch, Steak und Heu. Nein, doch Heu. Nein.'],
        streicheln: ['schnurrt, meckert und zischt im Kanon.'],
    },
    'zerberus': {
        futter: ['frisst mit einem Kopf und schnarcht mit zweien.'],
        streicheln: ['weckt die anderen beiden Köpfe, damit alle was davon haben.'],
    },
    'pegasus': {
        futter: ['trabt mit gebremsten Flügeln zum Hafer.'],
        streicheln: ['hebt fast ab, schaut sich um und geht lieber.'],
    },
    'mantikor': {
        futter: ['isst geziert durch die Spitze.'],
        streicheln: ['knurrt sehr elegant.'],
    },
    'kraken-baby': {
        futter: ['versenkt ein Papierschiff in der Suppe.'],
        streicheln: ['saugt sich mit acht kleinen „Plopps“ an dir fest.'],
    },
    'nessie': {
        futter: ['taucht auf und frisst. Dein Foto ist leider verwackelt.'],
        streicheln: ['posiert extra für dich. Wieder nichts drauf.'],
    },
    'bigfoot': {
        futter: ['tritt ganz leise an den Napf und hinterlässt winzige Spuren.'],
        streicheln: ['bittet dich, die Schuhgröße für dich zu behalten.'],
    },
    'chupacabra': {
        futter: ['teilt das Essen mit einer Ziege namens Uschi.'],
        streicheln: ['meckert zufrieden, das färbt eben ab.'],
    },
    'mottenmann': {
        futter: ['frisst und starrt dabei die Lampe an.'],
        streicheln: ['fragt, ob du vielleicht noch eine hellere Lampe hast.'],
    },
    'troll-internet': {
        futter: ['schreibt eine Ein-Stern-Bewertung und isst alles auf.'],
        streicheln: ['löscht heimlich einen gemeinen Kommentar.'],
    },
    'brueckentroll': {
        futter: ['fragt: „Zusammen oder getrennt?“'],
        streicheln: ['gewährt dir freie Überfahrt bis Monatsende.'],
    },
    'hoehlentroll': {
        futter: ['möchte bitte draußen essen.'],
        streicheln: ['atmet tief durch. Deine Hand ist angenehm geräumig.'],
    },
    'riese': {
        futter: ['ruft aus stolzer Höhe nach einer Trittleiter.'],
        streicheln: ['beugt sich gönnerhaft zu dir herunter. Also hinauf.'],
    },
    'zwergriese': {
        futter: ['isst eine ganz normale Portion.'],
        streicheln: ['freut sich völlig durchschnittlich.'],
    },
    'ork': {
        futter: ['kaut jeden Bissen zweiunddreißigmal und spürt hin.'],
        streicheln: ['atmet den Blutdurst weg und bedankt sich beim Universum.'],
    },
    'imp': {
        futter: ['holt dir nebenbei einen Kaffee.'],
        streicheln: ['fragt, ob das ins Praktikumszeugnis kommt.'],
    },
    'daemon': {
        futter: ['isst vor 22 Uhr, danach wird geputzt und gebetet. Nein, nur geputzt.'],
        streicheln: ['grollt aus der Tiefe, aber in Zimmerlautstärke.'],
    },
    'hoellenhund': {
        futter: ['spuckt Feuer und macht dann brav Sitz.'],
        streicheln: ['wirft sich auf den Rücken. Wer ist ein feiner Höllenhund?'],
    },
    'feuerteufel': {
        futter: ['zündelt am Essen. Es zischt nur.'],
        streicheln: ['bekommt immerhin warme Ohren.'],
    },
    'eiselementar': {
        futter: ['bestellt Streusel und Sahne dazu.'],
        streicheln: ['schmilzt dahin. Schnell, ins Gefrierfach!'],
    },
    'feuerelementar': {
        futter: ['flackert auf und duftet plötzlich nach Vanille.'],
        streicheln: ['wärmt dir genau einen Finger.'],
    },
    'luftelementar': {
        futter: ['lebt von Luft und dem bisschen Liebe.'],
        streicheln: ['seufzt und bittet dich, das Fenster zu schließen.'],
    },
    'sumpfmonster': {
        futter: ['nimmt Gurkenscheiben. Zwei davon für die Augen.'],
        streicheln: ['blubbert tiefenentspannt.'],
    },
    'schlammgolem': {
        futter: ['wischt den Napf, den Tisch und dann sich selbst weg. Fast.'],
        streicheln: ['schaut gerührt und reicht dir sofort ein Feuchttuch.'],
    },
    'strohgolem': {
        futter: ['isst kalt. Immer kalt.'],
        streicheln: ['raschelt und piekst ein bisschen.'],
    },
    'schneemann': {
        futter: ['isst die eigene Nase und bittet um eine neue Möhre.'],
        streicheln: ['zeigt dir die Sonnencreme. Du sagst lieber nichts.'],
    },
    'vogelscheuche': {
        futter: ['verteilt die Körner an sämtliche Vögel.'],
        streicheln: ['breitet die Arme aus. Das war sowieso schon so.'],
    },
    'nachtmahr': {
        futter: ['isst Baldrian mit warmer Milch.'],
        streicheln: ['schläft endlich mal durch. Bis eben.'],
    },
    'bettmonster': {
        futter: ['zieht den Teller mit langem Arm unters Bett.'],
        streicheln: ['greift nach deinem Knöchel, aber ganz liebevoll.'],
    },
    'schrankmonster': {
        futter: ['frisst die Motten aus deiner Wolljacke.'],
        streicheln: ['rät dir von diesen Schuhen ab.'],
    },
    'ghul': {
        futter: ['knabbert an einer Karotte und denkt an nichts Böses.'],
        streicheln: ['grinst mit Petersilie zwischen den Zähnen.'],
    },
    'lich': {
        futter: ['sucht die Seele in der Müslipackung.'],
        streicheln: ['fühlt kurz etwas. War da etwa eine Seele?'],
    },
    'kopfloser-reiter': {
        futter: ['überlegt, wo das Essen jetzt hinsoll.'],
        streicheln: ['nickt dankbar. Vermutlich.'],
    },
    'vampir': {
        futter: ['lässt den Knoblauch liegen und cremt nach.'],
        streicheln: ['zischt, weil du die Vorhänge offen gelassen hast, und kuschelt trotzdem.'],
    },
    'hexenkater': {
        futter: ['frisst nur aus dem linken Kessel.'],
        streicheln: ['schnurrt und wirft vorsorglich Salz über die Schulter.'],
    },
    'drachling': {
        futter: ['hickst und flambiert dabei den Nachtisch.'],
        streicheln: ['hickst eine kleine Rauchwolke in Herzform.'],
    },
    'kuscheldrache': {
        futter: ['legt das Futter auf eine Wärmflasche.'],
        streicheln: ['leiht dir die zweitbeste Wärmflasche. Nur geliehen.'],
    },
    'goldloser-drache': {
        futter: ['frisst und legt die leere Dose feierlich auf den Hort.'],
        streicheln: ['schenkt dir eine Pfandflasche. 25 Cent, reine Liebe.'],
    },
    'plueschdrache': {
        futter: ['knurrt, dass echte Drachen auch Watte fressen.'],
        streicheln: ['brüllt „Ich bin ECHT!“ und lässt sich weiterknuddeln.'],
    },
    'zahnfee': {
        futter: ['mahnt, danach aber bitte zu putzen.'],
        streicheln: ['prüft dein Gebiss und gibt dir zwanzig Cent raus.'],
    },
    'waldschrat': {
        futter: ['schwärmt vom Lieferdienst in der Stadt.'],
        streicheln: ['brummt, im Wald gäbe es so etwas ja nicht.'],
    },
    'wichtel': {
        futter: ['packt das Futter aus, freut sich höflich und wichtelt es weiter.'],
        streicheln: ['schenkt dir eine Duftkerze in Form eines Fußes.'],
    },
    'nixe': {
        futter: ['isst nur Zwieback.'],
        streicheln: ['bittet dich, mit dem Schaukeln aufzuhören.'],
    },
    'rumpelstilzchen': {
        futter: ['isst und klebt schnell die Hand übers Namensschild.'],
        streicheln: ['tanzt ums Feuer und fragt, ob jemand den Namen gelesen hat.'],
    },
    'froschkoenig': {
        futter: ['stimmt mit allen gemeinsam über das Menü ab.'],
        streicheln: ['bittet, nur noch mit „Bürger Frosch“ gestreichelt zu werden.'],
    },
    'kieselstein': {
        futter: ['isst nichts, früher sei man ja noch ein Massiv gewesen.'],
        streicheln: ['fühlt sich für einen Moment wieder wie 3000 Meter.'],
    },
    'ziegelstein': {
        futter: ['bleibt äußerlich hart, aber man hört ein leises Schmatzen.'],
        streicheln: ['bröckelt ein klein wenig vor Rührung.'],
    },
    'pfuetze': {
        futter: ['schlürft und ist danach zwei Zentimeter breiter.'],
        streicheln: ['schwappt dir freudig in die Socken.'],
    },
    'staubkorn': {
        futter: ['isst ein kleineres Staubkorn und träumt vom Planetendasein.'],
        streicheln: ['wird weggepustet, kommt aber zurück.'],
    },
    'bueroklammer': {
        futter: ['sagt: „Du scheinst zu füttern. Möchtest du Hilfe dabei?“'],
        streicheln: ['verbiegt sich zu einem kleinen Herz.'],
    },
    'stempel': {
        futter: ['stempelt „ABGELEHNT“ auf den Napf und frisst dann doch.'],
        streicheln: ['stempelt dir „GENEHMIGT“ auf die Hand. Das gab es noch nie.'],
    },
    'wecker': {
        futter: ['drückt beim Essen die Schlummertaste.'],
        streicheln: ['klingelt leise. Nur noch neun Minuten so weiter.'],
    },
    'toaster': {
        futter: ['nimmt das Brot und traut sich dann nicht, es herauszugeben.'],
        streicheln: ['glüht vor Verlegenheit und wirft vor Schreck eine Scheibe aus.'],
    },
    'kuehlschrank': {
        futter: ['nimmt das Futter und stellt es ordentlich ins zweite Fach.'],
        streicheln: ['brummt warm und macht dir ein kleines Licht an.'],
    },
    'drucker': {
        futter: ['frisst das Papier. Wie immer. Papierstau.'],
        streicheln: ['druckt „Ich mag dich“. Cyan ist jetzt leer.'],
    },
    'gummiente': {
        futter: ['hört dir beim Füttern geduldig zu. Moment, jetzt siehst du den Bug.'],
        streicheln: ['quietscht. Es klingt wie „Zeile 42“.'],
    },
    'brokkoli': {
        futter: ['trinkt durch die Wurzeln und wartet auf Vögel im Geäst.'],
        streicheln: ['rauscht mit der Krone.'],
    },
    'zwiebel': {
        futter: ['isst, und alle weinen.'],
        streicheln: ['schluchzt. Du auch. Niemand weiß, wer angefangen hat.'],
    },
    'kuerbis': {
        futter: ['isst schweigend. Das Messer bitte weglegen.'],
        streicheln: ['lächelt von selbst, ganz ohne Schnitzen.'],
    },
    'knoedel': {
        futter: ['blockt die Soße ab und kontert.'],
        streicheln: ['verbeugt sich nach dem Kampf. Rundum fair.'],
    },
    'brezel': {
        futter: ['will Salz auf die Wunden.'],
        streicheln: ['entspannt sich. Der Knoten sitzt jetzt allerdings noch fester.'],
    },
    'wackelpudding': {
        futter: ['lehnt Vanillesoße aus Überzeugung ab.'],
        streicheln: ['wackelt, bleibt aber bei der Meinung.'],
    },
    'keks': {
        futter: ['redet mit vollem Mund und krümelt dabei.'],
        streicheln: ['geht dir heute ausnahmsweise nicht auf selbigen.'],
    },
    'trank': {
        futter: ['gluckert bedenklich, aber sehr herzlich.'],
        streicheln: ['heilt dich um einen halben Lebenspunkt.'],
    },
    'schwert': {
        futter: ['erzählt beim Essen von früher, also von ganz früher, jedenfalls war da dieser Ritter …'],
        streicheln: ['bedankt sich in einer Rede. Sie läuft noch.'],
    },
    'schatztruhe': {
        futter: ['nimmt Futter nur zwischen neun und zwölf Uhr an.'],
        streicheln: ['öffnet ausnahmsweise auch nach Ladenschluss.'],
    },
    'zauberhut': {
        futter: ['frisst, und von drinnen ruft das Kaninchen: „Für mich auch!“'],
        streicheln: ['zieht zum Dank ein Kaninchen. Es wirkt genervt.'],
    },
    'kompass': {
        futter: ['zeigt zum Kühlschrank. Das war ja klar.'],
        streicheln: ['dreht sich vor Freude. Da lang geht es zum Pudding.'],
    },
    'topfpflanze': {
        futter: ['trinkt brav und steht plötzlich auf einem anderen Fensterbrett.'],
        streicheln: ['raschelt. Stand das eben nicht noch da drüben?'],
    },
    'wuerfel': {
        futter: ['würfelt um den Nachtisch. Eine Eins.'],
        streicheln: ['würfelt vor Freude. Eine Eins, aber eine sehr glückliche.'],
    },
};
