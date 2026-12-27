# Maintenance V143

- Fin réelle: aucune écriture déduite des trajets publics. Les données existantes ne sont pas réécrites; le champ manuel est conservé.
- Suivi: les estimations anciennes et hors connexion ne deviennent pas du temps réel. Les bandes de suivi après l'heure de fin ne sont maintenues que lorsqu'il reste une indication récente d'une course en retard (maximum 120 minutes). Le véhicule affecté au conducteur n'est pas certifié par OJP.
- Navigation: contrôles de contraste de la barre active et menus de tous les thèmes, sans changement de géométrie du calendrier.
- PWA: cache atomique V143 avec shell et ressources du même instant. Le nouveau service worker attend la fermeture des anciens clients. Le module de parcours porte un nom nouveau; V1 reste disponible aux anciens clients. Pour une mise à jour manuelle, fermer les fenêtres de l'application et ouvrir `actualiser.html`.
- Profils: retirer les numéros d'agent et anniversaires du JavaScript public; `getAccess` doit retourner ces informations pour les seules personnes autorisées. Apps Script version 57 sur l'URL existante; retour à version 56 possible. Les noms historiques utilisés pour les groupes/couleurs restent dans le frontend, et les anciennes révisions Git ne sont pas purgées. Ne pas réécrire l'historique sans sauvegarde et accord.
- Choix ATT: normalisation HH:mm, y compris heures avec secondes.
- Serveur: limite de dix tentatives incorrectes par compte par fenêtre de dix minutes via CacheService, protection complémentaire non exhaustive (le cache peut être évincé). Le code et les propriétés de sécurité restent privés. Vérifier aussi les protections au niveau Cloudflare.
- Performance: moins de recalculs de contexte, cache mémoire borné des propositions, pas de synchronisation périodique en arrière-plan. La recherche initiale de parcours et la décompression du catalogue restent dépendantes du navigateur.
- Worker: le patch public existant couvre OJP aux dates futures. Le test peut vérifier le Worker privé avec AS_WORKER_PATH; par défaut il vérifie seulement un extrait sans secrets de son générateur XML. Comparer avec le code actif avant tout déploiement.

Tests : `node --test tests/*.test.mjs`. Les tests sont synthétiques sauf horaires GTFS déjà dans le dépôt. Le navigateur réel et les réponses OJP dépendent de l'environnement; vérifier sur PC et PWA Android.
