// Test d'intégration : nécessite un PostgreSQL vide, indiqué par TEST_DATABASE_URL.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pino from 'pino';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { connect } from '../src/db.js';

const logger = pino({ level: 'silent' });
const config = loadConfig({
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  JWT_SECRET: 'x'.repeat(32),
  ADMIN_EMAIL: 'Admin@Example.com',
  ADMIN_PASSWORD: 'motdepasse-admin',
});
const reader = { email: `lea-${Date.now()}@example.com`, name: 'Léa', password: 'motdepasse-lea' };
let db;
let api;

before(async () => {
  // Deux réplicas qui démarrent ensemble ne doivent pas se gêner.
  const [first, second] = await Promise.all([connect(config, logger), connect(config, logger)]);
  await second.close();
  db = first;
  api = request(createApp({ config, db, logger }));
});
after(() => db.close());

test('inscription, connexion puis lecture du profil', async () => {
  const created = await api.post('/api/auth/register').send(reader).expect(201);
  assert.equal(created.body.user.role, 'member');
  assert.equal(created.body.user.password_hash, undefined);

  const login = await api.post('/api/auth/login').send(reader).expect(200);
  const me = await api.get('/api/auth/me').set('authorization', `Bearer ${login.body.token}`).expect(200);
  assert.equal(me.body.email, reader.email);
});

test('refuse un doublon, un mauvais mot de passe et un jeton absent', async () => {
  await api.post('/api/auth/register').send(reader).expect(409);
  await api.post('/api/auth/login').send({ ...reader, password: 'faux' }).expect(401);
  await api.post('/api/auth/login').send({ email: 'inconnu@example.com', password: 'faux' }).expect(401);
  await api.get('/api/auth/me').expect(401);
});

test('un visiteur ne peut pas s’attribuer le rôle admin', async () => {
  const res = await api.post('/api/auth/register')
    .send({ ...reader, email: `x${reader.email}`, role: 'admin' }).expect(201);
  assert.equal(res.body.user.role, 'member');
});

test('le compte administrateur initial existe', async () => {
  const res = await api.post('/api/auth/login')
    .send({ email: 'admin@example.com', password: 'motdepasse-admin' }).expect(200);
  assert.equal(res.body.user.role, 'admin');
});

test('sondes de santé', async () => {
  await api.get('/health/live').expect(200);
  await api.get('/health/ready').expect(200);
});
