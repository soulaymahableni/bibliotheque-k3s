// Test d'intégration : nécessite un MongoDB, indiqué par TEST_MONGO_URL.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import pino from 'pino';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { connect } from '../src/db.js';
import { JWT_ISSUER } from '../src/http.js';

const logger = pino({ level: 'silent' });
const config = loadConfig({
  MONGO_URL: process.env.TEST_MONGO_URL,
  MONGO_DB: `catalog_test_${Date.now()}`,
  JWT_SECRET: 'x'.repeat(32),
  INTERNAL_API_KEY: 'k'.repeat(32),
  SEED_DATA: 'true',
});
const bearer = (role) => `Bearer ${jwt.sign({ name: 'Test', role }, config.jwtSecret, { subject: randomUUID(), issuer: JWT_ISSUER })}`;
const book = { isbn: '978-2-07-036822-8', title: 'Test (1+1)', author: 'Autrice', year: 2020, genre: 'essai', total: 2 };
let db;
let api;

const create = async (isbn, total = 2) =>
  (await api.post('/api/books').set('authorization', bearer('admin')).send({ ...book, isbn, total }).expect(201)).body;
const internal = (id, action, loanId) =>
  api.post(`/internal/books/${id}/${action}`).set('x-internal-key', config.internalApiKey).send({ loanId });

before(async () => {
  db = await connect(config, logger);
  api = request(createApp({ config, db, logger }));
});
after(() => db.close());

test('liste et recherche, caractères spéciaux compris', async () => {
  assert.equal((await api.get('/api/books').expect(200)).body.length, 12);
  assert.equal((await api.get('/api/books').query({ q: 'camus' })).body[0].title, 'L’Étranger');
  await create('1111111111');
  assert.equal((await api.get('/api/books').query({ q: '(1+1)' })).body.length, 1);
  await api.get('/api/books').query({ genre: 'inconnu' }).expect(400);
});

test('seul un administrateur modifie le catalogue', async () => {
  await api.post('/api/books').send(book).expect(401);
  await api.post('/api/books').set('authorization', bearer('member')).send(book).expect(403);
  await create('2222222222');
  await api.post('/api/books').set('authorization', bearer('admin')).send({ ...book, isbn: '2222222222' }).expect(409);
});

test('la réservation est atomique et idempotente', async () => {
  const { id } = await create('3333333333', 2);
  const loanIds = Array.from({ length: 5 }, () => randomUUID());
  const codes = (await Promise.all(loanIds.map((l) => internal(id, 'reserve', l)))).map((r) => r.status);
  assert.deepEqual(codes.sort(), [200, 200, 409, 409, 409]);

  const other = (await create('4444444444', 2)).id;
  const loan = randomUUID();
  await internal(other, 'reserve', loan).expect(200);
  assert.equal((await internal(other, 'reserve', loan).expect(200)).body.available, 1);
  await internal(other, 'release', loan).expect(204);
  await internal(other, 'release', loan).expect(204);
  assert.equal((await api.get(`/api/books/${other}`)).body.available, 2);
});

test('un livre emprunté ne peut être ni supprimé ni réduit sous le nombre de prêts', async () => {
  const { id } = await create('5555555555', 2);
  const loan = randomUUID();
  await internal(id, 'reserve', loan).expect(200);
  const asAdmin = (r) => r.set('authorization', bearer('admin'));
  await asAdmin(api.delete(`/api/books/${id}`)).expect(409);
  const updated = await asAdmin(api.put(`/api/books/${id}`)).send({ ...book, isbn: '5555555555', total: 5 }).expect(200);
  assert.deepEqual([updated.body.available, updated.body.total], [4, 5]);
  await internal(id, 'release', loan).expect(204);
  await asAdmin(api.delete(`/api/books/${id}`)).expect(204);
  await api.get(`/api/books/${id}`).expect(404);
});

test('les routes internes exigent la clé interne', async () => {
  const { id } = await create('6666666666');
  await api.post(`/internal/books/${id}/reserve`).send({ loanId: randomUUID() }).expect(403);
});
