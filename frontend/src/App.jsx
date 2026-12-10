import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import RequireRole from './components/RequireRole';

import Login from './pages/public/Login';
import Inscription from './pages/public/Inscription';
import Activation from './pages/public/Activation';
import ResetPassword from './pages/public/ResetPassword';
import PremiereConnexion from './pages/public/PremiereConnexion';
import NouveauMotDePasse from './pages/public/NouveauMotDePasse';
import VerificationPublique from './pages/public/VerificationPublique';

import EtuDashboard from './pages/etudiant/Dashboard';
import NouvelleDemande from './pages/etudiant/NouvelleDemande';
import Confirmation from './pages/etudiant/Confirmation';
import EtuHistorique from './pages/etudiant/Historique';
import EtuDetail from './pages/etudiant/Detail';
import Correction from './pages/etudiant/Correction';
import NotificationsPage from './pages/etudiant/NotificationsPage';
import Profil from './pages/etudiant/Profil';

import DirDashboard from './pages/direction/Dashboard';
import FileDossiers from './pages/direction/FileDossiers';
import Etudiants from './pages/direction/Etudiants';
import Instruction from './pages/direction/Instruction';
import LettresAPublier from './pages/direction/LettresAPublier';
import VerificationPublication from './pages/direction/VerificationPublication';
import Archives from './pages/direction/Archives';

import DrDashboard from './pages/directeur/Dashboard';
import FileSignatures from './pages/directeur/FileSignatures';
import ControleSignature from './pages/directeur/ControleSignature';
import SignatureTerminee from './pages/directeur/SignatureTerminee';
import DrHistorique from './pages/directeur/Historique';
import Comptes from './pages/directeur/Comptes';
import Journal from './pages/directeur/Journal';
import Certificat from './pages/directeur/Certificat';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/connexion" replace />} />

      {/* Espace public : une connexion distincte par espace */}
      <Route path="/connexion" element={<Login role="etudiant" />} />
      <Route path="/direction/connexion" element={<Login role="direction" />} />
      <Route path="/directeur/connexion" element={<Login role="directeur" />} />
      <Route path="/inscription" element={<Inscription />} />
      <Route path="/activation" element={<Activation />} />
      <Route path="/mot-de-passe-oublie" element={<ResetPassword />} />
      <Route path="/reinitialiser" element={<NouveauMotDePasse />} />
      <Route path="/direction/activation" element={<PremiereConnexion />} />
      <Route path="/verification" element={<VerificationPublique />} />
      <Route path="/verification/:ref" element={<VerificationPublique />} />

      {/* Espace étudiant */}
      <Route path="/etudiant" element={<RequireRole role="etudiant"><AppLayout role="etudiant" /></RequireRole>}>
        <Route index element={<EtuDashboard />} />
        <Route path="nouvelle-demande" element={<NouvelleDemande />} />
        <Route path="confirmation/:id" element={<Confirmation />} />
        <Route path="demandes" element={<EtuHistorique />} />
        <Route path="demandes/:id" element={<EtuDetail />} />
        <Route path="demandes/:id/correction" element={<Correction />} />
        <Route path="notifications" element={<NotificationsPage role="etudiant" />} />
        <Route path="profil" element={<Profil />} />
      </Route>

      {/* Espace Direction */}
      <Route path="/direction" element={<RequireRole role="direction"><AppLayout role="direction" /></RequireRole>}>
        <Route index element={<DirDashboard />} />
        <Route path="dossiers" element={<FileDossiers />} />
        <Route path="etudiants" element={<Etudiants />} />
        <Route path="dossiers/:id" element={<Instruction />} />
        <Route path="lettres" element={<LettresAPublier />} />
        <Route path="lettres/:id" element={<VerificationPublication />} />
        <Route path="archives" element={<Archives />} />
        <Route path="notifications" element={<NotificationsPage role="direction" titre="Notifications administratives" sous="Suivez les événements affectant la file de contrôle et les dossiers attribués." />} />
      </Route>

      {/* Espace Directeur */}
      <Route path="/directeur" element={<RequireRole role="directeur"><AppLayout role="directeur" /></RequireRole>}>
        <Route index element={<DrDashboard />} />
        <Route path="signatures" element={<FileSignatures />} />
        <Route path="signatures/:id" element={<ControleSignature />} />
        <Route path="signatures/:id/terminee" element={<SignatureTerminee />} />
        <Route path="historique" element={<DrHistorique />} />
        <Route path="comptes" element={<Comptes />} />
        <Route path="certificat" element={<Certificat />} />
        <Route path="journal" element={<Journal />} />
      </Route>

      <Route path="*" element={<Navigate to="/connexion" replace />} />
    </Routes>
  );
}
