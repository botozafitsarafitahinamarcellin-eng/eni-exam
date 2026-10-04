// Menu de chaque espace. Le chemin vide correspond au tableau de bord.
export const MENUS = {
  admin: [
    { chemin: '', titre: 'Tableau de bord' },
    { chemin: 'referentiels', titre: 'Référentiels' },
    { chemin: 'sessions', titre: 'Années et sessions' },
    { chemin: 'affectation', titre: 'Affectation' },
    { chemin: 'planning', titre: 'Planning' },
    { chemin: 'enrolement', titre: 'Enrôlement facial' },
    { chemin: 'direct', titre: 'Vue en direct' },
    { chemin: 'rattrapage', titre: 'Rattrapage' },
    { chemin: 'statistiques', titre: 'Statistiques' },
  ],
  scolarite: [
    { chemin: '', titre: 'Tableau de bord' },
    { chemin: 'emargement', titre: "Feuilles d'émargement" },
    { chemin: 'decharge', titre: 'Décharge des copies' },
    { chemin: 'notes', titre: 'Saisie des notes' },
    { chemin: 'suivi', titre: 'Suivi et export' },
  ],
};