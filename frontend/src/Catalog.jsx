import { useCallback, useEffect, useRef, useState } from 'react';
import { GENRES, copies } from './genres.js';

// La hauteur du dos dépend du titre, sa largeur du nombre d'exemplaires.
const spineStyle = (book) => ({
  height: `${Math.min(100, 62 + book.title.length * 1.3)}%`,
  flexGrow: Math.min(book.total, 6),
});

export default function Catalog({ session, call, say, fail, setView }) {
  const [books, setBooks] = useState(null);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const rows = useRef({});
  const lastRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++lastRequest.current;
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (genre) params.set('genre', genre);
    try {
      const result = await call(`/books?${params}`);
      if (request !== lastRequest.current) return; // une recherche plus récente est partie
      setBooks(result);
      setError(null);
    } catch (err) {
      if (request === lastRequest.current) setError(err.message);
    }
  }, [call, query, genre]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  function select(book) {
    setSelected(book.id);
    rows.current[book.id]?.scrollIntoView({ block: 'center' });
  }

  async function borrow(book) {
    if (!session) {
      setView('connexion');
      return;
    }
    setBusy(book.id);
    try {
      const loan = await call('/loans', { method: 'POST', body: { bookId: book.id } });
      const due = new Date(loan.dueAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
      say(`« ${book.title} » est emprunté, à rendre le ${due}.`);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
      load();
    }
  }

  return (
    <>
      <h1>Que lisez-vous ensuite ?</h1>
      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <label>
          Rechercher
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Titre, auteur ou ISBN" />
        </label>
        <label>
          Genre
          <select value={genre} onChange={(e) => setGenre(e.target.value)}>
            <option value="">Tous</option>
            {Object.entries(GENRES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </form>

      {error && <p className="empty" role="alert">{error} <button className="quiet" onClick={load}>Réessayer</button></p>}
      {!error && !books && <p className="empty">Chargement du catalogue…</p>}
      {books?.length === 0 && <p className="empty">Aucun livre ne correspond. Essayez un autre mot ou un autre genre.</p>}

      {books?.length > 0 && (
        <>
          <div className="shelf-scroll">
            <div className="shelf">
              {books.slice(0, 24).map((book) => (
                <button
                  key={book.id}
                  className={`spine g-${book.genre}${book.available ? '' : ' out'}`}
                  style={spineStyle(book)}
                  aria-pressed={selected === book.id}
                  aria-label={`${book.title}, ${copies(book)}`}
                  onClick={() => select(book)}
                >
                  <span>{book.title}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="legend">Un dos en pointillés : tous les exemplaires sont sortis.</p>

          <ul className="books">
            {books.map((book) => (
              <li key={book.id} ref={(el) => { rows.current[book.id] = el; }} className={selected === book.id ? 'selected' : ''}>
                <span className={`swatch g-${book.genre}`} aria-hidden="true" />
                <div className="book-text">
                  <strong>{book.title}</strong>
                  <span>{book.author}, {book.year}</span>
                </div>
                <span className="genre">{GENRES[book.genre]}</span>
                <span className="stock">{copies(book)}</span>
                <button className="primary" disabled={!book.available || busy === book.id} onClick={() => borrow(book)}>
                  Emprunter
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
