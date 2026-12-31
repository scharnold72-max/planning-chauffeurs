# AS Calendrier — Fiche de route OJP 2.0 / Enchaînements proposés

## Fichiers

- `index.html` : ajoute le contexte des tranches et charge le module, sans changer les données enregistrées.
- `tl-tranche-route-v166.js` : panneau modal natif, recherche OJP, horaires publics et avertissements.
- `sw.js` : nouveau cache PWA pour ce module. Le catalogue public peut être mis en cache ; aucune réponse API ni donnée privée n'est mise en cache par le service worker.
- `docs/worker-route.patch` : modification du Worker Cloudflare existant. Ce fichier ne contient ni URL de GAS ni clé. Le Worker privé complet est fourni séparément à Arnold.
- `tests/tranche-route.test.mjs` : tests de logique avec données synthétiques. `tests/worker-route.test.mjs` : tests de génération XML. `tests/test_tranche_route.py` : scénario de navigateur à exécuter avec Playwright et Chromium installé.

## Comportement

Dans la fiche quotidienne, toucher une tranche ou son bouton « Carte de route », placé en bas à droite. Le panneau s'ouvre sans fermer la fiche quotidienne. Retour, X ou Échap referment uniquement le panneau. Les champs éditables restent indépendants.

Le module demande un StopEvent OJP 2.0 (both, PreviousCall et OnwardCall) pour le lieu de relève et l'heure renseignée dans le planning. Il affiche l'ensemble des arrêts rapportés pour la course (avant et après la relève). Le jour sélectionné et les heures sont convertis en Europe/Zurich.

Le catalogue GTFS public déjà intégré (`tl-relay-schedule-v1.json`) permet de rechercher un enchaînement de courses existantes compatible avec les deux heures et quais de relève. Si le code de relève nomme un quai que la ligne ne dessert pas, la recherche et la direction gardent l'arrêt publié pour cette ligne: SA2 est le quai B, mais la ligne 6 ne dessert Lausanne, Sallaz que sur le quai A. Les courses doivent se suivre au même arrêt terminal sans chevauchement. À chaque terminus, le bus arrivé le premier repart le premier; un départ à la même minute n'est pris que si aucun bus plus ancien n'attend. Sur la ligne 17, Croix-Péage ne garde qu'un bus: il prend la sortie suivante, et à Renens VD, gare la sortie du même minute est déjà le bus qui part, donc l'arrivée attend la sortie suivante. Le départ/retour dépôt est indiqué selon la tranche, sans inventer le trajet technique. Le résultat reste une proposition et non une affectation TL confirmée; d'autres enchaînements sont possibles. Les courses publiques sont ensuite vérifiées auprès d'OJP, par identifiant et horaires ou par séquence complète d'arrêts et horaires. La source et l'état de vérification sont affichés pour chaque course. Si OJP ne confirme pas la course, l'horaire public GTFS demeure explicitement non vérifié. Les références VehicleRef/OperatorRef identiques sont signalées; si elles divergent, un avertissement le précise. Si aucun enchaînement complet n'est trouvé, le module conserve la recherche OJP initiale. Pas de PDF ni de reconstitution de trajets techniques.

Le Worker limite la recherche à deux jours en arrière et 370 jours en avant; le fournisseur peut ne pas couvrir cette période. Le jour local courant utilise le mode explanatory, les autres jours le mode none. Les retards/avances affichés proviennent de TimetabledTime et EstimatedTime/ActualTime. Aucun temps réel = aucun retard inventé. Une actualisation échouée supprime les anciennes estimations et indique les horaires précédemment reçus. Maximum 12 requêtes OJP par chargement, deux en parallèle. Actualisation automatique espacée de 120 s pendant la tranche du jour (± marge), uniquement sur les courses proches de l'heure actuelle et lorsque le panneau est visible. Les autres fonctionnalités OJP ne changent pas.

Référence : https://opentransportdata.swiss/en/cookbook/open-journey-planner-ojp-landing-page/ojpstopeventrequest-2-0/

## Tests et déploiement prudent

1. Ne pas fusionner main ni déployer sur le Worker de production avant validation.
2. Sauvegarder le Worker actuel. Comparer son code à la sauvegarde fournie ; appliquer le patch seulement si le contexte correspond. Conserver OJP_API_KEY dans les secrets Cloudflare. Les fonctions Apps Script et la validation getAccess restent inchangées. Ne jamais commiter le Worker complet contenant la configuration GAS.
3. Créer une instance Worker de test (secret OJP_API_KEY configuré dans Cloudflare, URL GAS conforme à l'environnement autorisé). Héberger une copie de la branche dans un environnement de test contrôlé. La CORS et la validation de l'origine doivent rester restrictives et correspondre exactement à cet environnement. Dans la copie de test uniquement, renseigner API_URL vers le Worker de test et FRONTEND dans le Worker de test vers l'origine exacte de la copie. Ne pas réutiliser le service worker de production sur le même scope. Utiliser un compte de test autorisé, sans modifier ses données.
4. Ouvrir une journée existante et la fiche d'une tranche. Contrôler prise de service, terminus, quai, tous les arrêts de la course et retour sans perte de note. Répéter pour aujourd'hui, demain, J+7 et J+30, sur PC et Android/PWA en orientations portrait et paysage. Comparer avec une source officielle si nécessaire; ne jamais employer cette fiche comme instruction opérationnelle garantie quand l'affectation n'est pas confirmée.
5. En cas de données manquantes, contrôler la couverture OJP et les réponses (sans enregistrer de secret). Les courses techniques, changements de véhicule et blocs internes TL peuvent être indisponibles. La version ne doit pas inventer ces informations.
6. Après validation et accord séparé, prévoir déploiement Worker puis fusion de la branche, et vérifier le cache PWA. Ne pas modifier les secrets ni Apps Script.

Tests réalisés : vérification syntaxique Node des scripts et HTML, tests de logique synthétiques et de génération XML. Playwright n'a pas pu démarrer car aucun binaire Chromium n'était disponible dans l'environnement; les tests visuels et les réponses OJP réelles restent à valider. Les deux exemples du 29.12.2026 ont été contrôlés sur le catalogue public (12 courses ligne 4 et 4 courses ligne 9); les tests OJP complémentaires utilisent des réponses synthétiques. Les résultats réels OJP doivent être contrôlés sur l'application.

Commandes, depuis la racine :
```
node tests/tranche-route.test.mjs
node tests/tranche-route-plan.test.mjs
node tests/worker-route.test.mjs /chemin/vers/worker.js
# facultatif : pip install playwright ; playwright install chromium
python tests/test_tranche_route.py
```
