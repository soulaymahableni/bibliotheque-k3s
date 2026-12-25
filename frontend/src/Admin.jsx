import { useCallback, useEffect, useState } from 'react';
import { GENRES, copies } from './genres.js';

export default function Admin({ call, say, fail }) {
  const [books, setBooks] = useState([]);
  const [loans, setLoans] = useState([]);

  const load = useCallback(async () => {
    try {
      const [b, l] = await Promise.all([call('/books'), call('/loans/all')]);
      setBooks(b);
      setLoans(l.filter((loan) => loan.status === 'active'));
    } catch (err) {
      fail(err);
    }
  }, [call, fail]);
  useEffect(() => { load(); }, [load]);

  async function add(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    try {
      const book = await call('/books', {
        method: 'POST',
        body: { ...data, year: Number(data.year), total: Number(data.total) },
      });
      say(`« ${book.title} » est ajouté au catalogue.`);
      form.reset();
      load();
    } catch (err) {
      fail(err);
    }
  }

  async function remove(book) {
    if (!window.confirm(`Supprimer « ${book.title} » du catalogue ?`)) return;
    try {
      await call(`/books/${book.id}`, { method: 'DELETE' });
      say(`« ${book.title} » est supprimé.`);
      load();
    } catch (err) {
      fail(err);
    }
  }

  return (
    <>
      <h1>Gestion</h1>
      <form className="panel add" onSubmit={add}>
        <h2>Ajouter un livre</h2>
        <label className="wide">Titre<input name="title" required maxLength={200} /></label>
        <label className="wide">Auteur<input name="author" required maxLength={120} /></label>
        <label>ISBN<input name="isbn" required /></label>
        <label>Année<input name="year" type="number" required /></label>
        <label>
          Genre
          <select name="genre">
            {Object.entries(GENRES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>Exemplaires<input name="total" type="number" min={1} max={999} defaultValue={1} required /></label>
        <button className="primary">Ajouter</button>
      </form>

      <h2>Emprunts en cours</h2>
      {loans.length === 0 ? <p className="empty">Aucun livre n’est sorti.</p> : (
        <ul className="history">
          {loans.map((loan) => (
            <li key={loan.id}>
              <span>{loan.bookTitle}</span>
              <span>{loan.userName}, retour le {new Date(loan.dueAt).toLocaleDateString('fr-FR')}</span>
            </li>
          ))}
        </ul>
      )}

      <h2>Livres du catalogue</h2>
      <ul className="history">
        {books.map((book) => (
          <li key={book.id}>
            <span>{book.title}</span>
            <span>{copies(book)} <button className="quiet" aria-label={`Supprimer ${book.title}`} onClick={() => remove(book)}>Supprimer</button></span>
          </li>
        ))}
      </ul>
    </>
  );
}
