export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const fmtDateLong = (iso) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' ·') : '—';

export function duree(debut, fin) {
  if (!debut || !fin) return null;
  const jours = Math.round((new Date(fin) - new Date(debut)) / 86400000);
  if (jours <= 0) return null;
  return { jours, semaines: Math.round(jours / 7) };
}

export const initiales = (nom = '') =>
  nom.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join('').toUpperCase();

// Motif pseudo-aléatoire stable, utilisé uniquement pour le dessin décoratif de l'aperçu (le vrai SHA-256 vient du serveur).
export function fakeHash(str) {
  let h = 2166136261 >>> 0;
  let out = '';
  for (let i = 0; i < 64; i++) {
    h ^= str.charCodeAt(i % str.length) + i * 31;
    h = Math.imul(h, 16777619) >>> 0;
    out += (h >>> 24 & 15).toString(16);
  }
  return out.toUpperCase();
}

export function downloadFile(nom, contenu, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([contenu], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url; a.download = nom; a.click();
  URL.revokeObjectURL(url);
}

export function toCSV(lignes) {
  return '\uFEFF' + lignes.map((l) => l.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
}
