export const GENRES = {
  roman: 'Roman',
  'science-fiction': 'Science-fiction',
  jeunesse: 'Jeunesse',
  poésie: 'Poésie',
  essai: 'Essai',
};

export const copies = ({ available, total }) =>
  available ? `${available} sur ${total} disponible${available > 1 ? 's' : ''}` : 'Tous empruntés';
