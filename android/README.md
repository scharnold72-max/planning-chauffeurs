# AS Calendrier — pilote Android

Le site de production (`main`) reste inchangé. Le pilote conserve les accès et le calendrier web existants.

## Réveil automatique
- Deux alarmes indépendantes par conducteur : `Réveil` (80 minutes avant le début du service par défaut) et `Départ du domicile` (20 minutes avant le début du service par défaut). Valeurs modifiables, activation individuelle, sonnerie et vibration configurables.
- Calcul relatif au début réel prévu du service, quelle que soit l'heure (matin, après-midi, nuit), y compris lorsque l'alarme tombe la veille. Aucun déclenchement automatique pour repos, congé, vacances ou journée sans horaire valide.
- Mode manuel distinct. Recalcul et annulation des anciennes alarmes après synchronisation, changement de conducteur ou modification de journée. Stockage local privé et fonctionnement hors connexion sur la dernière planification connue.
- Android : prévoir AlarmManager.setAlarmClock, autorisations et état des alarmes exactes, notification et écran de réveil selon les autorisations, arrêt et répétition. Replanification après redémarrage ou changement d'heure. Tester le mode veille, écran verrouillé, absence de réseau, changement de journée et changement d'heure Europe/Zurich. Ne pas garantir le fonctionnement après arrêt forcé ou si les autorisations sont retirées.

## Minuteurs
- Début du service et fin de pause : réutiliser les calculs web existants, notification chronomètre native, uniquement pour le conducteur connecté. Respecter les réglages Rappels. Fenêtre flottante facultative avec autorisation explicite.
- Afficher la dernière synchronisation et signaler une planification périmée. Ne pas inventer d'horaire en cas de données incomplètes.

- Sonnerie de pause configurable indépendamment du réveil : activer/désactiver, choisir une sonnerie et la vibration, et définir le délai avant la reprise (par exemple 5 minutes). Option de sonnerie à la fin effective de la pause (0 minute). Recalculer à chaque modification des tranches et respecter le début de préparation du bus déjà déterminé par le calendrier. Utiliser une alarme native hors connexion, écran verrouillé et application fermée, sous réserve des permissions. Éviter les doublons et annuler les alertes obsolètes.

## Distribution et mises à jour
- APK pilote séparé, installation volontaire. Conserver le lien web et la base de données existants. Mise à jour directe du contenu web, sans réinstallation ; une nouvelle version APK signée est nécessaire pour modifier les fonctions natives (installation selon les règles Android).
- Aucun déploiement sur main avant validation. Le présent fichier définit les exigences ; ce n'est pas encore une application compilée ni testée.
