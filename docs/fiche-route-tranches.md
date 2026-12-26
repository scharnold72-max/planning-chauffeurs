# AS Calendrier — Fiche de route OJP 2.0 / Version de test

## Fichiers

- `index.html` : ajoute le contexte des tranches et charge le module, sans changer les données enregistrées.
- `tl-tranche-route-v1.js` : panneau modal natif, recherche OJP, paradas, horaires et avertissements.
- `sw.js` : nouveau cache PWA pour ce module. Aucun horaire ou résultat privé n'est mis en cache par le service worker.
- `docs/worker-route.patch` : modification du Worker Cloudflare existant. Ce fichier ne contient ni URL de GAS ni clé. Le Worker privé complet est fourni séparément à Arnold.
- `tests/tranche-route.test.mjs` : tests de logique avec données synthétiques. `tests/worker-route.test.mjs` : tests de génération XML. `tests/test_tranche_route.py` : scénario de navigateur à exécuter avec Playwright et Chromium installé.

## Comportement

Dans la fiche quotidienne, toucher une tranche ou son bouton « Carte de route », placé en bas à droite. Le panneau s'ouvre sans fermer la fiche quotidienne. Retour, X ou Échap referment uniquement le panneau. Les champs éditables restent indépendants.

Le module demande un StopEvent OJP 2.0 (both, PreviousCall et OnwardCall) pour le lieu de relève et l'heure renseignée dans le planning. Il affiche l'ensemble des arrêts rapportés pour la course (avant et après la relève). Le jour sélectionné et les heures sont convertis en Europe/Zurich.

Le quai connu doit correspondre. Une course avec heure exacte est préférée ; plusieurs correspondances ou un horaire proche sont présentés comme des candidats, jamais identifiés arbitrairement. La continuité de deux courses n'est retenue que si OJP fournit la même VehicleRef et le même OperatorRef, que leur chronologie et leur terminus correspondent, et qu'une seule course correspond. La voiture indiquée dans la tranche (par ex. 20-01) n'est pas en soi une VehicleRef publique. Même si les courses sont reliées par OJP, l'affectation TL reste non garantie. Une course partielle, annulée ou absente est signalée. Si l'identité de la voiture manque, les départs suivants disponibles sont proposés séparément, sans les attribuer au conducteur. Pas de PDF ni d'horaire fabriqué.

Le Worker limite la recherche à deux jours en arrière et 370 jours en avant; le fournisseur peut ne pas couvrir cette période. Le jour local courant utilise le mode explanatory, les autres jours le mode none. Les retards/avances affichés proviennent de TimetabledTime et EstimatedTime/ActualTime. Aucun temps réel = aucun retard inventé. Une actualisation échouée supprime les anciennes estimations et indique les horaires précédemment reçus. Consultation réseau seulement. Maximum 12 requêtes par chargement; actualisation automatique espacée de 120 s pendant la tranche du jour (± marge) et seulement si le panneau est visible. Les autres fonctionnalités OJP ne changent pas.

Référence : https://opentransportdata.swiss/en/cookbook/open-journey-planner-ojp-landing-page/ojpstopeventrequest-2-0/

## Tests et déploiement prudent

1. Ne pas fusionner main ni déployer sur le Worker de production avant validation.
2. Sauvegarder le Worker actuel. Comparer son code à la sauvegarde fournie ; appliquer le patch seulement si le contexte correspond. Conserver OJP_API_KEY dans les secrets Cloudflare. Les fonctions Apps Script et la validation getAccess restent inchangées. Ne jamais commiter le Worker complet contenant la configuration GAS.
3. Créer une instance Worker de test (secret OJP_API_KEY configuré dans Cloudflare, URL GAS conforme à l'environnement autorisé). Héberger une copie de la branche dans un environnement de test contrôlé. La CORS et la validation de l'origine doivent rester restrictives et correspondre exactement à cet environnement. Dans la copie de test uniquement, renseigner API_URL vers le Worker de test et FRONTEND dans le Worker de test vers l'origine exacte de la copie. Ne pas réutiliser le service worker de production sur le même scope. Utiliser un compte de test autorisé, sans modifier ses données.
4. Ouvrir une journée existante et la fiche d'une tranche. Contrôler prise de service, terminus, quai, tous les arrêts de la course et retour sans perte de note. Répéter pour aujourd'hui, demain, J+7 et J+30, sur PC et Android/PWA en orientations portrait et paysage. Comparer avec une source officielle si nécessaire; ne jamais employer cette fiche comme instruction opérationnelle garantie quand l'affectation n'est pas confirmée.
5. En cas de données manquantes, contrôler la couverture OJP et les réponses (sans enregistrer de secret). Les courses techniques, changements de véhicule et blocs internes TL peuvent être indisponibles. La version ne doit pas inventer ces informations.
6. Après validation et accord séparé, prévoir déploiement Worker puis fusion de la branche, et vérifier le cache PWA. Ne pas modifier les secrets ni Apps Script.

Tests réalisés : vérification syntaxique Node des scripts et HTML, tests de logique synthétiques et de génération XML. Playwright n'a pas pu démarrer car aucun binaire Chromium n'était disponible dans l'environnement; les tests visuels et les réponses OJP réelles restent à valider. Aucun test sur les données du conducteur ni modification de production effectués.

Commandes, depuis la racine :
```
node tests/tranche-route.test.mjs
node tests/worker-route.test.mjs /chemin/vers/worker.js
# facultatif : pip install playwright ; playwright install chromium
python tests/test_tranche_route.py
```
