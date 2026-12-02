BEGIN;

INSERT INTO matiere_classes (matiere_id, classe_id)
SELECT m.id, c.id
FROM matieres m
JOIN classes c
  ON c.annee_id = m.annee_id
 AND c.niveau = 'L1'
 AND c.parcours IN ('PRO', 'IG', 'ISII')
WHERE m.niveau = 'L1'
ON CONFLICT DO NOTHING;

COMMIT;
