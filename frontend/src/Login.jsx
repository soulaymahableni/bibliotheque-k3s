import { useState } from 'react';
import { api } from './api.js';

export default function Login({ onSession }) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(null);
    try {
      onSession(await api(creating ? '/auth/register' : '/auth/login', { method: 'POST', body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="panel login" onSubmit={submit}>
      <h1>{creating ? 'Créer un compte' : 'Se connecter'}</h1>
      {creating && (
        <label>
          Nom
          <input name="name" autoComplete="name" required minLength={2} maxLength={80} />
        </label>
      )}
      <label>
        Adresse e-mail
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Mot de passe
        <input
          name="password"
          type="password"
          autoComplete={creating ? 'new-password' : 'current-password'}
          required
          minLength={creating ? 10 : 1}
        />
        {creating && <small>10 caractères minimum</small>}
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{creating ? 'Créer un compte' : 'Se connecter'}</button>
      <button type="button" className="quiet" onClick={() => { setCreating(!creating); setError(null); }}>
        {creating ? 'J’ai déjà un compte' : 'Créer un compte'}
      </button>
    </form>
  );
}
