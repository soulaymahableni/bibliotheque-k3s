#!/usr/bin/env node
// Vérifie le parcours complet sur une application déployée.
// Usage : node scripts/smoke-test.mjs [http://localhost]
import assert from 'node:assert/strict';

const base = (process.argv[2] ?? 'http://localhost').replace(/\/$/, '');
let token;

async function call(method, path, expected, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  assert.equal(res.status, expected, `${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
  console.log(`OK  ${method} ${path} (${res.status})`);
  return res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text;
}

const html = await call('GET', '/', 200);
assert.match(html, /<title>BiblioCloud<\/title>/);

await call('GET', '/api/loans', 401);
const session = await call('POST', '/api/auth/register', 201, {
  email: `test-${Date.now()}@example.com`, name: 'Test', password: 'motdepasse-test',
});
token = session.token;
await call('GET', '/api/auth/me', 200);

const book = (await call('GET', '/api/books', 200)).find((b) => b.available > 0);
assert.ok(book, 'aucun livre disponible');
const loan = await call('POST', '/api/loans', 201, { bookId: book.id });
assert.equal((await call('GET', `/api/books/${book.id}`, 200)).available, book.available - 1);
await call('POST', '/api/loans', 409, { bookId: book.id });
assert.equal((await call('GET', '/api/loans', 200)).length, 1);
await call('POST', `/api/loans/${loan.id}/return`, 200);
assert.equal((await call('GET', `/api/books/${book.id}`, 200)).available, book.available);
await call('POST', '/api/books', 403, {});

// Les routes internes ne doivent pas atteindre le catalogue : c'est le front qui répond.
const internal = await fetch(`${base}/internal/books/${book.id}/reserve`);
assert.doesNotMatch(internal.headers.get('content-type') ?? '', /json/);
console.log('OK  /internal n’est pas exposé\n\nParcours complet validé.');
