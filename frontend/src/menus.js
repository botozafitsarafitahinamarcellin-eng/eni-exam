export const MENUS = {
  admin: [
    { chemin: '', label: 'Tableau de bord', icone: 'grid', titre: 'Tableau de bord' },
    { chemin: 'sessions', label: 'Années', icone: 'cal', titre: 'Année universitaire et sessions' },
    {
      chemin: 'referentiels',
      label: 'Référentiels',
      icone: 'users',
      titre: 'Référentiels',
      sous: [
        { chemin: 'etudiants', label: 'Étudiants', titre: 'Étudiants' },
        { chemin: 'matieres', label: 'Matières', titre: 'Matières' },
        { chemin: 'enseignants', label: 'Enseignants', titre: 'Enseignants' },
        { chemin: 'salles', label: 'Salles', titre: 'Salles' },
        { chemin: 'surveillants', label: 'Surveillants', titre: 'Surveillants' },
      ],
    },
    { chemin: 'enrolement', label: 'Enrôlement', icone: 'cam', titre: 'Enrôlement facial' },
    { chemin: 'affectation', label: 'Affectation', icone: 'list', titre: 'Affectation des étudiants' },
    { chemin: 'planning', label: 'Planning', icone: 'clock', titre: 'Emploi du temps' },
    { chemin: 'direct', label: 'Vue en direct', icone: 'eye', titre: 'Vue en direct des salles' },
    { chemin: 'profil', label: 'Mon profil', icone: 'user', titre: 'Mon profil' },
  ],
  scolarite: [
    { chemin: '', label: 'Tableau de bord', icone: 'grid', titre: 'Tableau de bord' },
    { chemin: 'decharge', label: 'Décharge', icone: 'file', titre: 'Décharge des copies' },
    { chemin: 'emargement', label: 'Liste', icone: 'print', titre: 'Liste des présences' },
    { chemin: 'suivi', label: 'Suivi', icone: 'list', titre: 'Suivi des décharges' },
    { chemin: 'profil', label: 'Mon profil', icone: 'user', titre: 'Mon profil' },
  ],
};