// Exécuté une seule fois, à la création du volume : utilisateur limité à la base « catalog ».
db.getSiblingDB('catalog').createUser({
  user: 'catalog',
  pwd: process.env.CATALOG_DB_PASSWORD,
  roles: [{ role: 'readWrite', db: 'catalog' }],
});
