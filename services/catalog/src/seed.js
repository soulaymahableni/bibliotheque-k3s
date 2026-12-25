export const seedBooks = [
  ['9782070360024', 'L’Étranger', 'Albert Camus', 1942, 'roman', 3],
  ['9782070368228', '1984', 'George Orwell', 1949, 'science-fiction', 2],
  ['9782070612758', 'Le Petit Prince', 'Antoine de Saint-Exupéry', 1943, 'jeunesse', 4],
  ['9782253004226', 'Germinal', 'Émile Zola', 1885, 'roman', 2],
  ['9782253096344', 'Les Misérables', 'Victor Hugo', 1862, 'roman', 1],
  ['9782253006329', 'Vingt mille lieues sous les mers', 'Jules Verne', 1870, 'science-fiction', 2],
  ['9782253010692', 'Les Fleurs du mal', 'Charles Baudelaire', 1857, 'poésie', 2],
  ['9782070413119', 'Madame Bovary', 'Gustave Flaubert', 1857, 'roman', 2],
  ['9782226257017', 'Sapiens', 'Yuval Noah Harari', 2011, 'essai', 3],
  ['9782070274000', 'Le Deuxième Sexe', 'Simone de Beauvoir', 1949, 'essai', 1],
  ['9782070541270', 'Harry Potter à l’école des sorciers', 'J. K. Rowling', 1997, 'jeunesse', 3],
  ['9782221252055', 'Dune', 'Frank Herbert', 1965, 'science-fiction', 2],
].map(([isbn, title, author, year, genre, available]) => ({
  isbn, title, author, year, genre, available, holds: [],
}));
