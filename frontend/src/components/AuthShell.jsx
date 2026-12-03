import Icon from './Icon';

// Gabarit des écrans d'authentification : panneau bleu institutionnel + formulaire.
export default function AuthShell({ eyebrow, headline, lead, photo, protect = 'Vos données et documents sont protégés.', children }) {
  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="logo">
          <img src="/assets/logo.png" alt="Logo Polytech ENSPD" />
          <div><b>ENSPD · POLYTECH DOUALA</b><span>ÉCOLE NATIONALE SUPÉRIEURE<br />POLYTECHNIQUE DE DOUALA</span></div>
        </div>
        <div className="eyebrow">{eyebrow || 'Plateforme institutionnelle'}</div>
        <h1>{headline}</h1>
        <p className="lead">{lead}</p>
        <div className="protect">
          <div className="ck"><Icon name="check" /></div>
          <div><b>Accès protégé</b><span>{protect}</span></div>
          {photo && <img src={`/assets/${photo}`} alt="" />}
        </div>
      </section>
      <section className="auth-form-side">
        <div className="inner">{children}</div>
        <div className="auth-foot">© 2026 ENSPD · Tous droits réservés</div>
      </section>
    </div>
  );
}
