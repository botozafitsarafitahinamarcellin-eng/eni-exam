import PageReferentiel from '../../components/PageReferentiel';

const CHAMPS = [
  {
    k: 'nom',
    label: 'Numéro de salle (3 chiffres)',
    placeholder: '001',
    salleNumero: true,
    inputMode: 'numeric',
    maxLength: 3,
    pattern: '[0-9]{3}',
    required: true,
  },
  { k: 'capacite', label: 'Nombre de tables', type: 'number', placeholder: '40' },
];

const COLONNES = [
  {
    k: 'nom',
    label: 'Nom',
    avatar: (salle) => {
      const numero = String(salle.nom || '').match(/(\d{3})\s*$/)?.[1] || '—';
      return <span className="pr-av pr-av-salle" aria-hidden="true">{numero}</span>;
    },
  },
  { k: 'capacite', label: 'Tables' },
  {
    k: 'occupation',
    label: 'Occupation',
    rendu: (l) => {
      const n = Number(l.nb_classes) || 0;
      return (
        <span className={`pr-badge ${n ? 'non occupation-salle-occupee' : 'ok occupation-salle-libre'}`}>
          {n ? `Occupée · ${n} classe${n > 1 ? 's' : ''}` : 'Libre'}
        </span>
      );
    },
  },
];

export default function Salles() {
  return <PageReferentiel ressource="salles" ajouter="Ajouter une salle" champs={CHAMPS} colonnes={COLONNES} />;
}