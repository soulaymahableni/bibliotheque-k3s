import { HttpError } from './http.js';

// Client HTTP du catalog-service : délai maximal et erreurs traduites.
export function createCatalogClient(config) {
  async function post(bookId, action, loanId) {
    let res;
    try {
      res = await fetch(`${config.catalogUrl}/internal/books/${bookId}/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-internal-key': config.internalApiKey },
        body: JSON.stringify({ loanId }),
        signal: AbortSignal.timeout(3000),
      });
    } catch (cause) {
      throw Object.assign(new HttpError(503, 'Le catalogue ne répond pas. Réessayez dans un instant.'), { cause });
    }
    if (res.status === 404 || res.status === 409) {
      throw new HttpError(res.status, (await res.json()).error);
    }
    if (!res.ok) throw new HttpError(503, 'Le catalogue ne répond pas. Réessayez dans un instant.');
    return res.status === 204 ? null : res.json();
  }
  return {
    reserve: (bookId, loanId) => post(bookId, 'reserve', loanId),
    release: (bookId, loanId) => post(bookId, 'release', loanId),
  };
}
