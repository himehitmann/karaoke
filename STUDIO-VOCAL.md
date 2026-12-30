# Studio vocal de Hime

Retrouve **Voix off** sous les images de la médiathèque dans [Hime](https://hime-lyrics-studio.formaskills-examens.workers.dev/?v=60ab7cf131d6), même sur un projet vide. La recherche de réglages reconnaît aussi « voix off », « micro » et « podcast ».

## Premier essai

1. Dans **Voix off → Texte**, écris deux phrases et conserve **Français · Siwis**. Choisis **Écouter** ou sélectionne un passage pour l’écouter seul. Sur le Web, ce premier essai télécharge environ 99 Mo de ressources publiques. Le navigateur vérifie et met en cache les fichiers. Le calcul peut prendre plusieurs minutes.
2. Choisis **Générer**. Modifie la seconde phrase, puis régénère. Le compteur indique combien de passages sont réutilisés. Modifier le volume ou une pause n’oblige pas à refaire le timbre.
3. Choisis **Télécharger WAV** ou **Ajouter au projet**. La seconde action crée un morceau et des repères de début et de fin par passage. Les paroles restent modifiables. L’ajout place le morceau dans la playlist.
4. Si tu fermes l’onglet, rouvre le même projet et relance la génération. Les prises déjà calculées et mémorisées sont réutilisées. Il faut confirmer à nouveau l’autorisation pour une voix personnelle.

L’historique reprend les rendus ajoutés à la médiathèque. Télécharge ou ajoute une version traitée avant de fermer la fenêtre pour conserver le mix final. Pour libérer l’espace, ouvre **Reprise et confidentialité** puis **Effacer les passages mémorisés**. Décocher la reprise efface aussi ces passages et arrête leur sauvegarde. Ces actions conservent le texte, les prises de référence et les morceaux déjà ajoutés.

**Dialogue** lit une réplique par ligne. Assigne une langue et un timbre à chaque rôle. Les sélecteurs C et D apparaissent lorsque leurs préfixes sont présents. Les lignes sans préfixe continuent le rôle précédent.

```text
A: Bonjour et bienvenue dans notre émission.
B: Good morning! [pause 400] Let’s begin.
C: Hola, ¿cómo estás?
D: Buongiorno!
```

Sous **Interprétation, débit et prononciation**, écris par exemple `Hime = Himé`, une règle par ligne. La substitution porte sur les mots entiers, sans changer les sous-titres. Les pauses explicites sont en millisecondes, de 0 à 60 000 par balise. Les styles ajustent la vitesse, le niveau, la hauteur et les pauses selon la ponctuation. La hauteur utilise un rééchantillonnage compensé par le débit du synthétiseur. Elle peut aussi modifier la couleur de la voix. Pour des chapitres, mets chaque partie sur sa propre ligne et coche **Proposer aussi un WAV par ligne**. Le ZIP contient le rendu entier et les chapitres.

**Importer un texte ou des sous-titres** accepte TXT, MD, SRT, VTT, DOCX et PDF avec une couche de texte. Les documents s’ajoutent au texte existant. Un fichier SRT ou VTT le remplace après confirmation. En navigateur, PDF.js demande environ 1,75 Mo au premier usage. DOCX utilise la décompression locale. Limites du lecteur navigateur pour PDF et Word de 20 Mio, 200 pages pour PDF et 500 000 caractères. Les scans nécessitent un OCR préalable. Les anciens .doc et les documents verrouillés ne sont pas pris en charge.

## Doubler une vidéo

1. Importe un SRT ou un VTT, ou colle directement les répliques avec leurs horaires. Si ton morceau possède déjà des paroles calées, ouvre **Voix off → Pistes**, sélectionne le morceau, puis **Doubler les paroles calées**. Tu peux reprendre une traduction existante. Vérifie que le texte choisi est complet.
2. Sélectionne une voix dans la langue du texte. **Caler la voix sur les sous-titres** garde les débuts, les fins et les silences. Une réplique trop courte est complétée par du silence. Si elle déborde, Hime réduit les bords silencieux puis rapproche des fragments de signal similaires, sans transposer la voix. Au-delà de ×1,35, Hime indique quelle réplique raccourcir. Tu peux aussi augmenter le débit ou décaler sa fin.
3. Place le curseur dans une réplique et choisis **Écouter la réplique** pour la vérifier seule, puis **Générer le doublage**. Écoute puis télécharge le WAV ou ajoute-le sur la timeline avec ses repères. Pour une lecture continue sans repères, décoche le calage. Le mode calé regroupe les phrases de chaque réplique et désactive la découpe en chapitres. Utilise les horaires pour exprimer les pauses.
4. Avec le [serveur vocal local](#installer-le-serveur-vocal-sur-son-ordinateur), choisis **Doubler une vidéo · MP4** sur le résultat WAV, puis sélectionne la vidéo. Un nouveau MP4 conserve les images et remplace toute la bande-son, musique comprise, par la voix en AAC. Le fichier d’origine est inchangé. Pour conserver un accompagnement, prépare le mix séparément. Ce bouton est distinct du format **MP4 audio**.

Exemple à coller dans le studio, en UTF-8.

```srt
1
00:00:00,400 --> 00:00:03,400
La lumière entre dans la pièce.

2
00:00:04,000 --> 00:00:08,800
La musique commence. Le rideau se lève.
```

Le calage suit les répliques. Il ne modifie pas les lèvres des personnes filmées et n’effectue aucune traduction automatique. Les repères doivent être croissants, sans chevauchement. Maximum de 10 000 répliques sur 3 h, 600 caractères et 60 secondes par réplique. Le doublage vidéo direct accepte une piste H.264 ou HEVC dans MP4 ou MOV, jusqu’à 256 Mio et 30 minutes. Le WAV PCM16 doit tenir dans 128 Mio. Le serveur complète une fin trop courte par du silence. Si la voix dépasse la vidéo de plus de 80 ms, il demande d’ajuster les repères.

## Utiliser un timbre avec autorisation

Dans **Mes voix**, téléverse une ou plusieurs prises du même locuteur, ou enregistre-les avec le micro. Le navigateur doit pouvoir décoder la piste audio, y compris pour les vidéos. Si nécessaire, convertis en WAV PCM. Évite la saturation, les pièces réverbérantes et les voix superposées. Une prise nette de 5 à 12 secondes constitue un bon départ.

La sélection repère les zones actives, les crêtes et la périodicité. Elle privilégie les portions nettes, atténue le grave et égalise le niveau de chaque prise. Plusieurs prises se partagent les 25 secondes du profil. **Isoler la voix** lance UMX-HQ si un accompagnement est présent. La détection du signal ne certifie ni la présence d’un seul locuteur ni son identité.

- La création et la reproduction d’un profil requièrent deux confirmations distinctes. La déclaration d’autorisation ne prouve pas l’identité du locuteur. Conserve une autorisation adaptée à l’usage, à la durée et à la diffusion prévue. Signale la synthèse au public.
- Le mode **Automatique** utilise la couleur spectrale si le navigateur annonce au plus 4 Go de mémoire, au plus deux processeurs logiques, ou si le texte dépasse 600 caractères. Sinon il propose OpenVoice. L’utilisateur peut imposer chaque mode. Le réglage spectral transforme le spectre du son. OpenVoice convertit le timbre après synthèse. Le débit, l’accent et une partie du timbre de la source peuvent subsister.
- **Écouter la voix d’origine** permet une comparaison à position identique. Le téléchargement conserve la version transformée.
- Clique sur le nom pour renommer un profil. **Supprimer** retire la référence du projet et de son stockage après enregistrement. Supprime séparément les pistes dérivées, les fichiers téléchargés et les archives que tu souhaites effacer. Si le média sert aussi de morceau, il reste tant que ce morceau en dépend.
- Les données du projet résident dans le profil du navigateur, sans chiffrement applicatif. Elles sont incluses dans les archives .hime. Sur un appareil partagé, utilise un compte système séparé et chiffre le disque. Ne partage pas une archive contenant des prises privées.
- Dans **Voix du morceau → Autre voix**, le service Seed-VC distant reste facultatif et nécessite une autorisation d’envoi distincte. Il transmet à Hugging Face la référence et les passages chantés sélectionnés. Les modes locaux n’ont pas besoin de cette option. Aucune prise n’est utilisée par Hime pour entraîner un modèle.

## Pistes, chant et export

Dans **Voix off → Pistes**, sélectionne un morceau et choisis **Séparer voix et musique**. Le WAV de voix, le résidu instrumental et le mix d’origine sont disponibles séparément ou en ZIP. Le séparateur peut laisser des traces, surtout sur les chœurs et les sons très réverbérés. **Remplacer la voix du morceau** ouvre le traitement existant qui préserve l’interprétation et remixe le chant. Le traitement de la voix mélangée et celui de la prise de référence ont des réglages d’isolation distincts.

Avec le serveur vocal et FFmpeg, ouvre **Chant, effets et format d’export** après avoir préparé un son. Tu peux nettoyer et compresser la voix, normaliser le mix vers −16 LUFS, raccourcir les silences ou ajouter une octave, une tierce, une quinte ou un chœur. Les intervalles fixes ne tiennent pas compte des changements d’accord. Applique-les au chant isolé. Le retrait des silences invalide les repères de texte, ils sont donc retirés de la version raccourcie.

Avec WORLD, **Justesse douce** rapproche les portions voisées de la note chromatique la plus proche. **Parole** accentue l’intonation. Les deux **Esquisses** appliquent une mélodie et un accompagnement originaux à une voix isolée de 0,25 à 90 secondes. Le rythme syllabique reste celui de la prise. Commence par générer un texte avec la voix de ton choix, puis applique la ballade ou la version électro. Pour traiter un fichier compressé, ajoute-le aux sons et utilise **Préparer le son entier**.

Pour **chanter une partition MIDI**, installe également WORLD. Génère une voix ou prépare une piste vocale isolée. Sous **Chant, effets et format d’export**, choisis **Chanter une partition MIDI…** ou les commandes MIDI dans le menu Traitement. Importe ta mélodie ou teste les douze notes proposées. Elles servent à transformer ton propre son. Applique le traitement et compare les pistes dans le lecteur.

- **MIDI · suivre la partition** répartit le signal vocal sur les notes et insère les silences de la partition. La nouvelle durée remplace celle de la voix. Les anciens repères disparaissent de cette version.
- **MIDI · garder le rythme** ajuste les hauteurs en gardant la durée, les pauses et les repères de la voix. C’est le mode conseillé avec des sous-titres.
- Utilise un fichier MIDI standard 0 ou 1 avec une seule piste de notes monophoniques, entre 36 et 83, sans percussion ni accords. La piste de tempo peut être séparée. Limites de 256 Kio, 1 024 notes de 60 ms minimum et 90 s. Le calage temporel accepte une durée cumulée de notes de 0,5 à 2,5 fois la plage utile de la voix. Une longue pause peut rester incompatible avec une note brève.
- La méthode analyse le son et ses zones voisées. Elle ne connaît pas la syllabe que tu souhaites associer à chaque note. Les respirations, intervalles extrêmes et mélanges de voix peuvent donner des artefacts. La justesse mesurée ne suffit pas à évaluer le naturel ou la ressemblance du timbre.

Le menu n’affiche que les encodeurs disponibles. WAV PCM16 et FLAC sont sans perte. Les autres choix donnent MP3, Vorbis dans OGG ou AAC dans ADTS, M4A et MP4 audio. Les profils correspondent à 96, 160 et 256 kbit/s demandés, ou aux niveaux Vorbis 2, 5 et 8. Le débit réalisé dépend du codec. Les fréquences proposées sont 24, 44,1 et 48 kHz. Pour une vidéo avec image, utilise **Exporter la vidéo** dans l’éditeur.

## Installer le serveur vocal sur son ordinateur

Le serveur est facultatif. Pour la synthèse Web, utilise une origine HTTPS. La page HTML ouverte directement depuis le disque n’a pas accès au moteur de synthèse. Le serveur historique du kit hors connexion et le serveur vocal sont deux programmes distincts.

1. Télécharge le [dépôt complet](https://github.com/himehitmann/karaoke/archive/refs/heads/claude/great-ride-bo764p.zip) et extrais-le. Travaille depuis le dossier contenant index.html. Prévois Python 3.11 ou 3.12, un navigateur récent et FFmpeg avec les encodeurs nécessaires dans le PATH. Les essais utilisent Linux x86-64, Python 3.12 et Chromium.
2. Dans un terminal, exécute les commandes ci-dessous. Le premier lancement vérifie les 19 fichiers publics du manifeste et installe environ 104 Mo dans le dossier utilisateur .hime/speech. Aucun fichier personnel n’est inclus dans cette installation.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/requirements-voice.txt
python tools/vocal_server.py --install
```

Sous Windows, utilise PowerShell depuis le même dossier.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r tools\requirements-voice.txt
.venv\Scripts\python.exe tools\vocal_server.py --install
```

Ouvre [Hime local](http://127.0.0.1:48192/). Pour les sessions suivantes, conserve le même port et lance la dernière commande sans `--install`. Le serveur sert le studio, les poids et les API depuis la boucle locale. Il n’accepte pas les origines tierces. Une autre adresse ou un autre port possède son propre stockage. Transfère un projet avec une archive .hime si tu changes d’origine. Ferme le serveur avec Ctrl+C.

Pour les partitions MIDI, les esquisses et la justesse, installe en plus `python -m pip install -r tools/requirements-score.txt` puis redémarre le serveur. PyWORLD peut demander un compilateur C++ et les en-têtes Python. La version testée emploie setuptools 80.9.0 car elle dépend de pkg_resources. En cas d’indisponibilité, les autres traitements restent utilisables. Le serveur sans ONNX Runtime conserve le moteur WASM du navigateur si les modèles sont installés.

Pour changer le dossier de modèles, ajoute `--models CHEMIN` à chaque lancement. En cas d’erreur d’intégrité, relance avec `--install` pour restaurer les fichiers absents ou altérés. Ne publie pas ce service local sur Internet. Il n’intègre ni comptes ni gestion de locataires.

## Fonctionnement et maintenance

| Élément | Rôle |
|---|---|
| narration.js | Interface, profil, file de passages, cache en mémoire, assemblage, annulation et insertion de pistes |
| narration-cache.js | Reprise locale dans IndexedDB, séparation par projet, suppression par profil |
| dub-timeline.js | Validation SRT et VTT, calage vocal WSOLA, contrôle des durées |
| tools/dub_video.py | Vérification du MP4 ou MOV et remplacement du son avec FFmpeg et ffprobe |
| read-document.js | Lecture DOCX et PDF locale, garde-fous de taille et empreintes des modules |
| tts-worker.js et tts-assets.json | Dictionnaires, phonèmes, jetons, voix Kokoro, validation SHA-256 et cache du navigateur |
| studio.js, clone-worker.js, vocal-worker.js | Analyse des prises, séparation UMX, transformation, mélange et sauvegarde des médias |
| tools/vocal_server.py | Serveur restreint à 127.0.0.1, moteur CPU natif et conversions FFmpeg |
| tools/vocal_score.py | F0 WORLD, intonation, justesse, accompagnement et lecture de partitions MIDI |
| tools/build.py et sw.js | Reconstruction du HTML autonome, versions des ressources et inventaire hors ligne |

Une tâche par fenêtre avance phrase par phrase. Les phrases sont regroupées par unités de 180 caractères environ. Le moteur limite chaque appel à 360 jetons de prononciation et reprend la suite. Les pauses et repères sont calculés en échantillons de 24 kHz. En mémoire, 400 passages restent accessibles tant que la fenêtre est ouverte. Avec la reprise activée par défaut, le moteur écrit aussi les passages terminés dans la base IndexedDB propre au projet. La clé tient compte du texte prononcé après substitution, de la voix, des octets de la référence et des réglages de synthèse. Le gain et les pauses sont appliqués à l’assemblage. Le décompte dans le studio indique la réserve du projet entier, y compris les versions précédentes. Seules les correspondances exactes sont reprises.

Le son intermédiaire est conservé sans chiffrement applicatif. Il ne figure pas dans l’archive .hime. La suppression d’un profil efface ses passages. La corbeille du projet efface la base correspondante. Un quota insuffisant ou un stockage indisponible est signalé dans le studio, qui reste utilisable dans la fenêtre courante. Une heure mono à 24 kHz représente environ 346 Mo pour les passages en flottants 32 bits, ou le double avec la version de comparaison, et 173 Mo pour le WAV 16 bits final. Garde des sauvegardes des versions importantes.

Le cache public contient les modèles, jamais le texte ou le profil. Le navigateur contrôle les empreintes des composants téléchargés, y compris avant de charger le JavaScript du phonémiseur. Pour une utilisation hors connexion, installe le studio complet depuis **Projet → Utiliser hors connexion** puis génère une phrase avec chaque voix souhaitée avant de couper le réseau. Si un service worker est déjà actif, autorise temporairement les services en ligne pour le téléchargement. Les navigateurs peuvent évincer ces ressources. Le serveur local avec les modèles téléchargés permet d’éviter cette dépendance au cache.

### API privée

Toutes les requêtes POST exigent l’origine exacte de la page, une longueur connue et l’en-tête `X-Hime: local`. Les fichiers temporaires d’un export sont nettoyés en sortie. Le serveur traite au plus deux requêtes simultanées et sérialise l’inférence native sur une session de deux threads. L’annulation interrompt le navigateur et empêche la publication du résultat. Un calcul natif déjà commencé peut se terminer sur le serveur avant que sa ressource soit libérée.

| Route | Entrée | Sortie |
|---|---|---|
| GET /voice-api/info | Aucune | Capacités effectivement présentes |
| GET /speech-model/NOM | Entrée connue et vérifiée | Octets du modèle |
| POST /voice-api/speak | JSON avec ids, voice et speed, au plus 8 Kio | PCM flottant mono 24 kHz |
| POST /voice-api/document?format=pdf | PDF ou DOCX selon le paramètre, 32 Mio maximum | Texte UTF-8 |
| POST /voice-api/midi | Partition MIDI | Nombre de notes, tempo initial, changements de tempo et durée |
| POST /voice-api/score?format=wav&rate=24000&bitrate=160&effect=score | Taille du MIDI sur 4 octets en ordre réseau, MIDI puis WAV | Audio selon score ou score_timing |
| POST /voice-api/dub | Taille de la vidéo sur 4 octets en ordre réseau, MP4 ou MOV puis WAV | Vidéo MP4 avec piste AAC |
| POST /voice-api/encode?format=mp3&rate=44100&bitrate=160&effect=none | WAV PCM, 512 Mio maximum | Audio encodé |

Le service renvoie 403 si l’origine est interdite, 413 si le corps est trop grand, 422 pour des paramètres ou fichiers non traitables et 503 si la capacité est occupée. Le navigateur décode certaines sources en entier. Découpe les sessions de plusieurs heures en chapitres. Le conteneur WAV RIFF est limité à environ 4 Gio et la construction du ZIP à 512 Mio dans cette interface.

### Dépendances et licences

- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) et [version ONNX sélectionnée](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231) publiés sous Apache 2.0. La version int8 et les dix styles sont téléchargés séparément. Vérifie aussi les attributions et les droits des voix avant toute diffusion.
- [espeak-phonemizer 0.2.0](https://www.npmjs.com/package/espeak-phonemizer/v/0.2.0) déclaré GPL-3.0-only et [eSpeak NG](https://github.com/espeak-ng/espeak-ng) sous GPL. Les modules viennent du paquet public à la demande. Avant toute redistribution ou commercialisation d’un ensemble, examiner les obligations de licence, de notices et de fourniture des sources correspondantes. Les téléchargements séparés ne suffisent pas à résoudre la question de la compatibilité.
- ONNX Runtime sous MIT, [PDF.js](https://github.com/mozilla/pdf.js) sous Apache 2.0, pypdf sous BSD-3-Clause, NumPy sous BSD, [PyWORLD](https://github.com/JeremyCCHsu/Python-Wrapper-for-World-Vocoder) sous MIT et WORLD sous licence BSD modifiée. La licence de FFmpeg dépend de sa compilation et de ses encodeurs. Voir aussi les notices du dépôt pour OpenVoice, UMX-HQ, Whisper, les exemples et les polices.
- Aucune licence de moteur ne confère une autorisation de reproduire une personne, d’exploiter sa prestation ou d’utiliser une œuvre musicale.

### Vérifier une modification

Exécute le build après chaque modification de ressource livrée. Pour ajouter une voix, vérifie les droits, la forme de son vecteur de style, la langue eSpeak et les identifiants dans le navigateur et le manifeste. Mets à jour le contrôle du nombre de fichiers dans le test de profilage. Un moteur de remplacement doit retourner du PCM mono fini, avec durée connue. Préserve les tests d’intégrité, de consentement et d’annulation.

```sh
python tools/build.py
python tools/vocal_server_test.py
python tools/test_vocal_score.py
python tools/test_dub_video.py
python tools/read-document52.py
node tools/vocal-e2e.cjs
HIME_BOOK=1 node tools/vocal-resume.cjs
node tools/vocal-profile.cjs
HIME_LONG=1 node --test tools/*.test.cjs
```

Les parcours navigateur nécessitent Playwright et Chromium. Le test des documents utilise aussi reportlab et python-docx. Le parcours de bout en bout utilise un projet vierge et le micro simulé de Chromium. Lance le serveur vocal avec les modèles au préalable. Le test de reprise exige aussi WORLD, ffprobe et FFmpeg avec libx264 et AAC. HIME_BOOK ajoute un essai d’assemblage de deux heures par répétition de trois phrases synthétisées. Il ne mesure pas le temps de synthèse d’un roman inédit. Le profilage sous Linux lance son propre serveur, échantillonne les processus et accepte HIME_MODELS et HIME_PORT. Les tests de conversion longue sont documentés dans les scripts voice-benchmark52 et dans le protocole de l’étude. Toute comparaison de qualité requiert aussi des écoutes humaines et des enregistrements expressément autorisés.
