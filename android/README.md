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

- Annonces vocales facultatives pendant la pause : par défaut toutes les 10 minutes, intervalle personnalisable, activation indépendante de la sonnerie. Annoncer le temps restant jusqu'à la reprise effective et le lieu de reprise issu de la tranche suivante, ainsi que l'heure si disponible (ex. « Il vous reste vingt minutes. Reprise à quatorze heures trente à Saint-François. »). Ne jamais inventer le lieu ; utiliser le code connu ou signaler un lieu non renseigné. Respecter la préparation du bus et les corrections des horaires, arrêter les annonces à la reprise, annuler les anciennes annonces après synchronisation. Utiliser TextToSpeech Android avec voix française hors ligne installée si disponible, langue et volume configurables ; tester écran verrouillé, application fermée, mode veille, audio Bluetooth et permissions. Signaler les limites du système et ne pas garantir la ponctualité des annonces périodiques en veille profonde sans validation sur appareil. L'alarme de fin de pause demeure indépendante.

## Rendez-vous personnels et test sans modifier une journée TL
- Réutiliser les champs existants `date`, `start`, `end`, `title` et `lead` de chaque rendez-vous personnel. Déclencher le minuteur natif à l'heure de rappel choisie et une alarme/annonce optionnelle selon les réglages personnels, indépendamment du planning de service. Ne pas appliquer les alarmes Réveil et Départ du domicile d'une journée TL à ces rendez-vous. Annuler ou reprogrammer après suppression/modification. Protéger la confidentialité sur l'écran verrouillé (titre masqué par défaut, affichage facultatif).
- Cas de test : rendez-vous personnel dans 15 minutes, rappel 10 minutes avant ; verrouiller le téléphone, vérifier l'affichage, la sonnerie et l'annonce, puis supprimer le rendez-vous. Un rendez-vous permet de tester les mécanismes communs mais pas les calculs spécifiques des pauses et du réveil TL.

## Distribution et mises à jour
- APK pilote séparé, installation volontaire. Conserver le lien web et la base de données existants. Mise à jour directe du contenu web, sans réinstallation ; une nouvelle version APK signée est nécessaire pour modifier les fonctions natives (installation selon les règles Android).
- Aucun déploiement sur main avant validation. Le présent fichier définit les exigences ; ce n'est pas encore une application compilée ni testée.

## Réglages du pilote 0.2
Réveil et départ activables séparément. Annonces avant le service : délai initial (60 min), fréquence (10 min), puis fréquence après l'heure de départ (5 min par défaut). Champ vide ou 0 = aucune répétition pour cette phase. Pause et rendez-vous ont leurs propres fréquences ; les annonces de rendez-vous sont désactivées par défaut. SFS = Saint-François Sud (confirmé par le conducteur). Les autres codes sont lus tels quels en attendant le PDF TL. Le pilote utilise les notifications Android et la synthèse vocale ; pas encore de répertoire partagé, de fenêtre flottante, ni de validation sur téléphone. Les annonces à intervalle court peuvent être retardées par Android en veille profonde. Le APK de débogage n'a pas encore de signature de distribution pérenne.

## Comportement du réveil (confirmation)
Le Réveil automatique est une vraie alarme sonore répétée en boucle jusqu'à une action explicite « Arrêter » (ou « Répéter » si activé), et non une simple notification. Prévoir une commande accessible depuis l'écran verrouillé et la notification, selon les permissions Android, ainsi qu'un arrêt de sécurité en cas de défaillance. Les deux autres possibilités (rappels périodiques et rappels avant le début du service) sont indépendantes : elles annoncent le temps restant puis s'arrêtent d'elles-mêmes. Le pilote 0.2 ne met pas encore en œuvre la sonnerie continue ; elle doit être développée et testée avant utilisation comme réveil principal.
