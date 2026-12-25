// Test d'intégration : nécessite un PostgreSQL, indiqué par TEST_DATABASE_URL.
// Le catalogue est simulé pour provoquer les pannes.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import jwt from 'jsonwebtoken';
import pino from 'pino';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { connect } from '../src/db.js';
import { HttpError, JWT_ISSUER } from '../src/http.js';

const logger = pino({ level: 'silent' });
const config = loadConfig({
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  JWT_SECRET: 'x'.repeat(32),
  INTERNAL_API_KEY: 'k'.repeat(32),
  CATALOG_URL: 'http://catalogue.invalid',
});
const down = async () => { throw new HttpError(503, 'panne'); };
const catalog = {};
let db;
let api;
let token;
let released;

const newUser = (role = 'member') =>
  `Bearer ${jwt.sign({ name: 'Léa', role }, config.jwtSecret, { subject: randomUUID(), issuer: JWT_ISSUER })}`;
const borrow = (bookId, as = token) => api.post('/api/loans').set('authorization', as).send({ bookId });
const giveBack = (id, as = token) => api.post(`/api/loans/${id}/return`).set('authorization', as);
const list = async () => (await api.get('/api/loans').set('authorization', token).expect(200)).body;
const newBook = () => randomBytes(12).toString('hex');

before(async () => {
  db = await connect(config, logger);
  api = request(createApp({ config, db, logger, catalog }));
});
beforeEach(() => {
  token = newUser();
  released = [];
  catalog.reserve = async () => ({ title: 'Dune', author: 'Frank Herbert' });
  catalog.release = async (_book, loan) => { released.push(loan); };
});
after(() => db.close());

test('emprunter puis rendre', async () => {
  const { body: loan } = await borrow(newBook()).expect(201);
  assert.equal(loan.bookTitle, 'Dune');
  await giveBack(loan.id).expect(200);
  await giveBack(loan.id).expect(404);
  assert.deepEqual(released, [loan.id]);
  assert.equal((await list())[0].status, 'returned');
});

test('un même livre ne s’emprunte pas deux fois en même temps', async () => {
  const book = newBook();
  const codes = (await Promise.all([borrow(book), borrow(book)])).map((r) => r.status);
  assert.deepEqual(codes.sort(), [201, 409]);
});

test('si le catalogue refuse ou tombe, aucun emprunt ne subsiste', async () => {
  const book = newBook();
  catalog.reserve = down;
  await borrow(book).expect(503);
  assert.equal((await list()).length, 0);
  catalog.reserve = async () => ({ title: 'Dune', author: 'Frank Herbert' });
  await borrow(book).expect(201);
});

test('si la libération échoue, le livre reste emprunté', async () => {
  const { body: loan } = await borrow(newBook()).expect(201);
  catalog.release = down;
  await giveBack(loan.id).expect(503);
  assert.equal((await list())[0].status, 'active');
});

test('chacun ne voit et ne rend que ses emprunts', async () => {
  const { body: loan } = await borrow(newBook()).expect(201);
  await giveBack(loan.id, newUser()).expect(404);
  await api.get('/api/loans/all').set('authorization', token).expect(403);
  await api.get('/api/loans/all').set('authorization', newUser('admin')).expect(200);
  await giveBack(loan.id, newUser('admin')).expect(200);
});

test('la connexion est obligatoire', () => api.get('/api/loans').expect(401));
