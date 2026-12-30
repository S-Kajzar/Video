/**
 * Envoi des shorts d'industrie.education sur YouTube.
 * Toutes les 5 minutes, ce script lit programme.json (dépôt public S-Kajzar/Video) et publie
 * les vidéos dont l'heure est arrivée. Aucun mot de passe ni jeton n'est écrit ici.
 * Pour l'installer : choisir la fonction « installer », puis Exécuter.
 * Pour tout arrêter : choisir la fonction « arreter », puis Exécuter.
 */
const PROGRAMME = 'https://raw.githubusercontent.com/S-Kajzar/Video/refs/heads/claude/project-thread-frz44w/youtube/programme.json';
const DEPOT = 'https://raw.githubusercontent.com/S-Kajzar/Video/';
const VIDEO_TEMOIN = 'FU07uZWcFyg'; // une vidéo déjà en ligne sur la chaîne, pour vérifier que c'est la bonne
const RETARD_MAX_H = 48;            // au-delà, une vidéo en retard n'est plus envoyée
const ESSAIS_MAX = 3;

function installer() {
  const chaine = verifierChaine_();
  arreter();
  ScriptApp.newTrigger('publier').timeBased().everyMinutes(5).create();
  console.log('Chaîne reconnue : ' + chaine.snippet.title + '. Installation terminée.');
  publier();
}

function arreter() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
}

function publier() {
  const verrou = LockService.getScriptLock();
  if (!verrou.tryLock(1000)) return; // un envoi est déjà en cours
  try {
    const memoire = PropertiesService.getScriptProperties();
    const lire = id => JSON.parse(memoire.getProperty(id) || '{}');
    const noter = (id, etat) => memoire.setProperty(id, JSON.stringify(etat));
    const programme = JSON.parse(UrlFetchApp.fetch(PROGRAMME).getContentText());
    const maintenant = Date.now();
    const erreurs = [];
    let envoye = false;

    programme.videos.forEach(v => {
      const etat = lire(v.id);
      if (etat.video) { miniature_(v, etat, noter); return; }
      const retard = maintenant - new Date(v.date).getTime();
      if (!(retard >= 0) || retard > RETARD_MAX_H * 3600e3) return;
      if (envoye || (etat.essais || 0) >= ESSAIS_MAX) return; // une seule vidéo par passage
      envoye = true;
      etat.essais = (etat.essais || 0) + 1;
      noter(v.id, etat);
      try {
        etat.video = dejaEnLigne_(v.titre) || envoyer_(v);
        noter(v.id, etat);
        console.log(v.id + ' : https://www.youtube.com/shorts/' + etat.video);
      } catch (e) {
        erreurs.push(v.id + ' : ' + e.message);
      }
    });
    if (erreurs.length) throw new Error(erreurs.join(' | '));
  } finally {
    verrou.releaseLock();
  }
}

function envoyer_(v) {
  const reponse = YouTube.Videos.insert({
    snippet: { title: v.titre, description: v.description, tags: v.motsCles, categoryId: '27', defaultLanguage: 'fr' },
    status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: true }
  }, 'snippet,status', telecharger_(v.video, 'video/mp4'));
  return reponse.id;
}

/** YouTube n'accepte la miniature d'un short qu'une fois la vidéo traitée : on la pose aux passages suivants. */
function miniature_(v, etat, noter) {
  if (!v.miniature || etat.miniature || (etat.essaisMiniature || 0) >= 6) return;
  etat.essaisMiniature = (etat.essaisMiniature || 0) + 1;
  try {
    YouTube.Thumbnails.set(etat.video, telecharger_(v.miniature, 'image/jpeg'));
    etat.miniature = true;
  } catch (e) {
    console.log('Miniature de ' + v.id + ' pas encore acceptée : ' + e.message);
  }
  noter(v.id, etat);
}

function telecharger_(adresse, type) {
  if (adresse.indexOf(DEPOT) !== 0) throw new Error('adresse hors du dépôt : ' + adresse);
  return UrlFetchApp.fetch(adresse).getBlob().setContentType(type);
}

/** Évite un doublon : cherche le même titre parmi les 20 dernières vidéos de la chaîne. */
function dejaEnLigne_(titre) {
  const liste = verifierChaine_().contentDetails.relatedPlaylists.uploads;
  const recentes = YouTube.PlaylistItems.list('snippet', { playlistId: liste, maxResults: 20 }).items || [];
  const trouvee = recentes.find(r => r.snippet.title === titre);
  return trouvee ? trouvee.snippet.resourceId.videoId : null;
}

function verifierChaine_() {
  const chaine = (YouTube.Channels.list('snippet,contentDetails', { mine: true }).items || [])[0];
  const temoin = (YouTube.Videos.list('snippet', { id: VIDEO_TEMOIN }).items || [])[0];
  if (!chaine || !temoin || temoin.snippet.channelId !== chaine.id) {
    throw new Error('Ce compte Google n\'est pas celui de la chaîne industrie.education' +
      (chaine ? ' (chaîne trouvée : ' + chaine.snippet.title + ')' : '') + '. Rien n\'a été envoyé.');
  }
  return chaine;
}
