import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import { PIECES, PIECE_TYPES } from '../pieces';

const StageContext = createContext(null);
export const useStage = () => useContext(StageContext);

const DOC_CODES = { ...Object.fromEntries(PIECES.map((x) => [x.libelle, x.type])), 'Informations de la demande': 'autre' };
const VIDE = { demandes: [], notifications: [], comptes: [], etudiants: [], journal: [] };
const LISTE = { etudiant: '/demandes', direction: '/direction/demandes', directeur: '/directeur/demandes' };

// docMotif : libellé affiché par les pages ; docCode : valeur technique renvoyée par l'API
const norm = (d) => ({ ...d, docCode: d.docMotif, docMotif: d.docMotifLibelle || d.docMotif });

export function StageProvider({ children }) {
  const { user } = useAuth();
  const [state, setState] = useState(VIDE);
  const [ready, setReady] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const role = user?.role;
  const uid = user?.id;

  const refresh = useCallback(async () => {
    if (!role) { setState(VIDE); setReady(false); return; }
    try {
      const [demandes, notif, comptes, journal, etudiants] = await Promise.all([
        api(LISTE[role]),
        api('/notifications'),
        role === 'directeur' ? api('/directeur/comptes') : [],
        role === 'directeur' ? api('/journal?limite=200') : [],
        role === 'direction' ? api('/direction/etudiants') : [],
      ]);
      setState({
        demandes: demandes.map(norm),
        notifications: notif.notifications.map((n) => ({ ...n, role, type: n.ton })),
        comptes, journal, etudiants,
      });
    } catch { /* erreur réseau ponctuelle : on garde l'état précédent */ }
    setReady(true);
  }, [role, uid]);

  useEffect(() => {
    setReady(false);
    refresh();
    if (!role) return undefined;
    const t = setInterval(refresh, 20000); // rafraîchissement périodique (nouveaux dossiers, notifications)
    return () => clearInterval(t);
  }, [refresh, role]);

  const actions = useMemo(() => {
    const numId = (ref) => {
      const d = stateRef.current.demandes.find((x) => x.id === ref);
      if (!d) throw new Error('Demande introuvable.');
      return d.idDemande;
    };
    const post = async (path, body) => { const r = await api(path, { method: 'POST', body }); await refresh(); return r; };

    const formOf = (data, files, soumettre) => {
      const f = new FormData();
      f.set('entreprise', data.entreprise); f.set('destinataire', data.destinataire || ''); f.set('adresse', data.adresse || '');
      f.set('emailEntreprise', data.emailEntreprise || ''); f.set('mission', data.mission || ''); f.set('duree', String(data.duree || '1'));
      f.set('debut', data.debut); f.set('fin', data.fin); f.set('soumettre', soumettre ? 'true' : 'false');
      PIECE_TYPES.forEach((t) => { if (files?.[t]) f.set(t, files[t]); });
      return f;
    };

    return {
      refresh,
      // --- Étudiant
      async saveDemande(data, files, statut = 'soumise', existingId) {
        const form = formOf(data, files, statut === 'soumise');
        const r = existingId
          ? await api(`/demandes/${numId(existingId)}`, { method: 'PUT', form })
          : await api('/demandes', { method: 'POST', form });
        await refresh();
        return r.id;
      },
      async resubmit(id, fichier) {
        const d = stateRef.current.demandes.find((x) => x.id === id);
        if (!d) throw new Error('Demande introuvable.');
        if (!fichier) return post(`/demandes/${d.idDemande}/soumettre`);
        const champ = PIECE_TYPES.includes(d.docCode) ? d.docCode : 'certificat_scolarite';
        const form = formOf({ ...d, emailEntreprise: d.emailEntreprise }, { [champ]: fichier }, true);
        const r = await api(`/demandes/${d.idDemande}`, { method: 'PUT', form });
        await refresh();
        return r;
      },
      // --- Direction
      startControl: (id) => post(`/direction/demandes/${numId(id)}/controle`),
      approve: (id) => post(`/direction/demandes/${numId(id)}/approuver`),
      returnForCorrection: (id, docLabel, motif) =>
        post(`/direction/demandes/${numId(id)}/renvoyer`, { motif, docMotif: DOC_CODES[docLabel] || 'autre' }),
      verifySignature: (id) => api(`/direction/demandes/${numId(id)}/verification-signature`),
      async publish(id) {
        try { return await post(`/direction/demandes/${numId(id)}/publier`); }
        catch (e) { await refresh(); throw e; }
      },
      // --- Directeur
      prepareSignature: (id) => api(`/directeur/demandes/${numId(id)}/signature/preparer`, { method: 'POST' }),
      sign: (id, signature) => post(`/directeur/demandes/${numId(id)}/signature`, signature ? { signature } : {}),
      async createCompte({ nom, email, service }) {
        const r = await post('/directeur/comptes', { nom, email, service });
        return { compte: r.compte, lien: r.devLienInvitation || null };
      },
      async setCompteStatut(id, statut) {
        const r = await api(`/directeur/comptes/${id}/statut`, { method: 'PATCH', body: { statut } });
        await refresh();
        return r;
      },
      async setEtudiantArchive(matricule, archive) {
        const r = await api(`/direction/etudiants/${matricule}/archive`, { method: 'PATCH', body: { archive } });
        await refresh();
        return r;
      },
      async setCompteArchive(id, archive) {
        const r = await api(`/directeur/comptes/${id}/archive`, { method: 'PATCH', body: { archive } });
        await refresh();
        return r;
      },
      // --- Notifications
      async markAllRead() { await api('/notifications/lues', { method: 'POST' }); await refresh(); },
      pieceUrl: (id, idPiece) => `/demandes/${numId(id)}/pieces/${idPiece}`,
      lettreUrl: (id) => `/demandes/${numId(id)}/lettre`,
      brouillonUrl: (id) => `/directeur/demandes/${numId(id)}/signature/brouillon`,
    };
  }, [refresh]);

  return <StageContext.Provider value={{ ...state, ready, ...actions }}>{children}</StageContext.Provider>;
}
