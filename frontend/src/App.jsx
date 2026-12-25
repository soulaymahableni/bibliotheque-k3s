import { useCallback, useEffect, useState } from 'react';
import { api, loadSession, saveSession } from './api.js';
import Admin from './Admin.jsx';
import Catalog from './Catalog.jsx';
import Loans from './Loans.jsx';
import Login from './Login.jsx';

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [view, setView] = useState('catalogue');
  const [notice, setNotice] = useState(null);

  const updateSession = useCallback((next) => {
    saveSession(next);
    setSession(next);
  }, []);

  // Appel authentifié : une session expirée ramène à la connexion.
  const call = useCallback(
    async (path, options) => {
      try {
        return await api(path, { ...options, token: session?.token });
      } catch (err) {
        if (err.status === 401 && session) {
          updateSession(null);
          setView('connexion');
        }
        throw err;
      }
    },
    [session, updateSession],
  );

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const say = useCallback((text) => setNotice({ text, error: false }), []);
  const fail = useCallback((err) => setNotice({ text: err.message, error: true }), []);
  const shared = { session, call, say, fail, setView };

  const tabs = [['catalogue', 'Catalogue']];
  if (session) tabs.push(['emprunts', 'Mes emprunts']);
  if (session?.user.role === 'admin') tabs.push(['gestion', 'Gestion']);

  return (
    <>
      <header className="top">
        <span className="brand">BiblioCloud</span>
        <nav aria-label="Navigation principale">
          {tabs.map(([id, label]) => (
            <button key={id} className="tab" aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </nav>
        {session ? (
          <div className="account">
            <span>{session.user.name}</span>
            <button
              className="quiet"
              onClick={() => {
                updateSession(null);
                setView('catalogue');
              }}
            >
              Se déconnecter
            </button>
          </div>
        ) : (
          <button className="primary account" onClick={() => setView('connexion')}>
            Se connecter
          </button>
        )}
      </header>

      <main>
        {view === 'catalogue' && <Catalog {...shared} />}
        {view === 'emprunts' && session && <Loans {...shared} />}
        {view === 'gestion' && session?.user.role === 'admin' && <Admin {...shared} />}
        {view === 'connexion' && (
          <Login
            onSession={(next) => {
              updateSession(next);
              setView('catalogue');
            }}
          />
        )}
      </main>

      <div className="notice-area" role="status">
        {notice && <p className={notice.error ? 'notice error' : 'notice'}>{notice.text}</p>}
      </div>
    </>
  );
}
