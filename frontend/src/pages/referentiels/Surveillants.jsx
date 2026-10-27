import PageReferentiel from '../../components/PageReferentiel';

const CHAMPS = [
  {
    k: 'titre',
    label: 'Titre',
    defaut: 'Mr',
    options: [
      { valeur: 'Mr', label: 'Monsieur' },
      { valeur: 'Mme', label: 'Madame' },
    ],
  },
  { k: 'nom', label: 'Nom', placeholder: 'Randria' },
  { k: 'contact', label: 'Contact (facultatif)', placeholder: '034 00 000 11' },
];

const COLONNES = [
  { k: 'nom', label: 'Nom', avatar: true, avatarCouleur: true, prefixe: 'titre' },
  { k: 'contact', label: 'Contact' },
];

export default function Surveillants() {
  return <PageReferentiel ressource="surveillants" ajouter="Ajouter un surveillant" champs={CHAMPS} colonnes={COLONNES} />;
}