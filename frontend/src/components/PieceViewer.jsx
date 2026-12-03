import { useEffect, useState } from 'react';
import { apiBlob } from '../api/client';

// Affiche un fichier protégé du backend (PDF ou image) : récupéré avec le jeton puis montré via une URL locale.
export default function PieceViewer({ path, nom }) {
  const [src, setSrc] = useState(null);
  const [type, setType] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    let url; let vivant = true;
    setSrc(null); setErr('');
    apiBlob(path).then((b) => { if (!vivant) return; url = URL.createObjectURL(b); setType(b.type); setSrc(url); })
      .catch((e) => vivant && setErr(e.message));
    return () => { vivant = false; if (url) URL.revokeObjectURL(url); };
  }, [path]);

  if (err) return <div className="fake-doc"><div><b>Document indisponible</b><p className="small mt">{err}</p></div></div>;
  if (!src) return <div className="fake-doc"><div className="muted">Chargement du document…</div></div>;
  return (
    <div>
      {type.startsWith('image/')
        ? <img src={src} alt={nom} style={{ maxWidth: '100%', border: '1px solid var(--bordure)', borderRadius: 6 }} />
        : <iframe title={nom} src={src} style={{ width: '100%', height: 420, border: '1px solid var(--bordure)', borderRadius: 6, background: '#fff' }} />}
      <p className="small mt"><a href={src} target="_blank" rel="noreferrer">Ouvrir dans un nouvel onglet ↗</a></p>
    </div>
  );
}
