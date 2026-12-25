import { useCallback, useEffect, useState } from 'react';

const day = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });

export default function Loans({ call, say, fail, setView }) {
  const [loans, setLoans] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(
    () => call('/loans').then((l) => { setLoans(l); setError(null); }).catch((e) => setError(e.message)),
    [call],
  );
  useEffect(() => { load(); }, [load]);

  async function giveBack(loan) {
    setBusy(loan.id);
    try {
      await call(`/loans/${loan.id}/return`, { method: 'POST' });
      say(`« ${loan.bookTitle} » est rendu.`);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
      load();
    }
  }

  const active = loans?.filter((l) => l.status === 'active') ?? [];
  const returned = loans?.filter((l) => l.status === 'returned') ?? [];

  return (
    <>
      <h1>Mes emprunts</h1>
      {error && <p className="empty" role="alert">{error}</p>}
      {!loans && !error && <p className="empty">Chargement de vos emprunts…</p>}
      {loans && active.length === 0 && (
        <p className="empty">
          Vous n’avez aucun livre en cours. <button className="quiet" onClick={() => setView('catalogue')}>Parcourir le catalogue</button>
        </p>
      )}
      <ul className="slips">
        {active.map((loan) => {
          const late = new Date(loan.dueAt) < new Date();
          return (
            <li key={loan.id} className="slip">
              <div>
                <strong>{loan.bookTitle}</strong>
                <span>{loan.bookAuthor}</span>
              </div>
              <p className={late ? 'stamp late' : 'stamp'}>
                {late ? 'En retard depuis le' : 'À rendre le'}
                <b>{day(loan.dueAt)}</b>
              </p>
              <button className="primary" disabled={busy === loan.id} onClick={() => giveBack(loan)}>Rendre</button>
            </li>
          );
        })}
      </ul>
      {returned.length > 0 && (
        <>
          <h2>Déjà rendus</h2>
          <ul className="history">
            {returned.map((loan) => (
              <li key={loan.id}><span>{loan.bookTitle}</span><span>rendu le {day(loan.returnedAt)}</span></li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
