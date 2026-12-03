import { useState } from 'react';
import Icon from './Icon';
import { STATUTS } from '../data/mock';

export function Badge({ statut, tone, children, court = false }) {
  const s = STATUTS[statut];
  const t = tone || s?.tone || 'neutral';
  return <span className={`badge tone-${t}`}>{children || (court ? s.court : s.label)}</span>;
}

export function StatCard({ icon, label, value, hint, tone = 'info' }) {
  return (
    <div className="card stat">
      <div className={`ico tone-${tone}`}><Icon name={icon} /></div>
      <div>
        <div className="lab">{label}</div>
        <div className="val">{typeof value === 'number' ? String(value).padStart(2, '0') : value}</div>
        <div className={`hnt txt-${tone}`}>{hint}</div>
      </div>
    </div>
  );
}

export function PageHead({ title, subtitle, children }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  );
}

export function Field({ label, hint, error, children, required }) {
  return (
    <div className="field">
      <label>{label}{required && ' *'}</label>
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="error">{error}</span>}
    </div>
  );
}

export function PasswordInput({ value, onChange, placeholder = '••••••••••••', autoComplete, invalid }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pwd">
      <input className={`input ${invalid ? 'invalid' : ''}`} type={show ? 'text' : 'password'} value={value} onChange={onChange} placeholder={placeholder} autoComplete={autoComplete} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>
        <Icon name={show ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}

export function Modal({ title, subtitle, onClose, children, actions }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        {subtitle && <p className="sub">{subtitle}</p>}
        {children}
        {actions && <div className="actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Timeline({ etapes, courante, dates = {}, warn = false }) {
  return (
    <ol className="timeline">
      {etapes.map((e, i) => {
        const etat = i < courante ? 'done' : i === courante ? (warn ? 'warn' : 'current') : 'pending';
        return (
          <li key={e.titre} className={etat}>
            <span className="dot">{etat === 'done' ? <Icon name="check" /> : etat === 'current' || etat === 'warn' ? '•' : i + 1}</span>
            <div>
              <b>{e.titre}</b>
              <small>{etat === 'pending' ? 'À venir' : dates[i] || ''}</small>
              <small>{e.texte}</small>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function Notice({ type = 'info', title, children }) {
  return <div className={`notice ${type}`}>{title && <b>{title}</b>}{children}</div>;
}

export function EmptyRow({ cols, children = 'Aucun résultat.' }) {
  return <tr><td colSpan={cols} className="empty">{children}</td></tr>;
}
