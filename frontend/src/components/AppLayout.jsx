import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import Icon from './Icon';
import { useAuth } from '../context/AuthContext';
import { useStage } from '../context/StageContext';
import { initiales } from '../utils';

const NAV = {
  etudiant: {
    titre: 'Espace étudiant', espace: 'Espace Étudiant', base: '/etudiant',
    items: [['', 'Tableau de bord'], ['/nouvelle-demande', 'Nouvelle demande'], ['/demandes', 'Mes demandes'], ['/notifications', 'Notifications'], ['/profil', 'Mon profil']],
  },
  direction: {
    titre: 'Espace Direction', espace: 'Espace Direction', base: '/direction',
    items: [['', 'Vue d’ensemble'], ['/dossiers', 'Dossiers à traiter'], ['/etudiants', 'Étudiants'], ['/lettres', 'Lettres à publier'], ['/archives', 'Archives'], ['/notifications', 'Notifications']],
  },
  directeur: {
    titre: 'Espace Directeur', espace: 'Espace Directeur', base: '/directeur',
    items: [['', 'Vue d’ensemble'], ['/signatures', 'Signatures en attente'], ['/historique', 'Historique des signatures'], ['/comptes', 'Comptes Direction'], ['/certificat', 'Certificat de signature'], ['/journal', 'Journal d’audit']],
  },
};

export default function AppLayout({ role }) {
  const cfg = NAV[role];
  const { user, logout } = useAuth();
  const { notifications, refresh, ready } = useStage();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const nonLues = notifications.filter((n) => n.role === role && !n.lu).length;
  const sortir = () => { logout(); navigate(role === 'etudiant' ? '/connexion' : `/${role}/connexion`); };
  const sousTitre = user.sous || 'Étudiant(e)';

  return (
    <div className="app">
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
        <div className="brand">
          <img src="/assets/logo.png" alt="Logo Polytech ENSPD" />
          <strong>GESTION DES STAGES</strong>
          <span>ENSPD · Polytech Douala</span>
        </div>
        <div className="nav-title">{cfg.titre}</div>
        <nav className="nav" aria-label="Navigation principale">
          {cfg.items.map(([to, label], i) => (
            <NavLink key={to} to={cfg.base + to} end={to === ''}>
              <span className="n">{i + 1}</span>{label}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <div className="userchip">
            <div className="avatar">{initiales(user.nom)}</div>
            <div><div className="nm">{user.nom}</div><div className="rl">{sousTitre}</div></div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={sortir}>Se déconnecter</button>
          <div className="row between small muted">
            <span>Aide &amp; assistance</span>
            <button className="link-btn small" onClick={(e) => { e.stopPropagation(); refresh(); }}>Actualiser</button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="row">
            <button className="icon-btn burger" onClick={() => setOpen(true)} aria-label="Ouvrir le menu"><Icon name="menu" /></button>
            <div className="crumb"><small>Espace de travail</small><b>{cfg.espace}</b></div>
          </div>
          <div className="tools">
            <label className="search"><Icon name="search" /><input placeholder="Rechercher…" aria-label="Rechercher" /></label>
            <button className="icon-btn" onClick={() => navigate(`${cfg.base}/notifications`.replace('/directeur/notifications', '/directeur'))} aria-label="Notifications">
              <Icon name="bell" />{nonLues > 0 && <span className="dot">{nonLues}</span>}
            </button>
            <div className="userchip">
              <div className="avatar">{initiales(user.nom)}</div>
              <div style={{ lineHeight: 1.2 }}><div className="nm">{user.nom}</div><div className="rl">{sousTitre}</div></div>
            </div>
          </div>
        </header>
        <main className="content">{ready ? <Outlet /> : <p className="muted">Chargement…</p>}</main>
      </div>
    </div>
  );
}
