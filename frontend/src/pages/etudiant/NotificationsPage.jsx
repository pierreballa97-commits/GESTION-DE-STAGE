import Icon from '../../components/Icon';
import { PageHead } from '../../components/ui';
import { useStage } from '../../context/StageContext';
import { useToast } from '../../context/UIContext';
import { fmtDateTime } from '../../utils';

const ICONES = { info: 'bell', ok: 'check', warn: 'alert' };

// Centre de notifications partagé (étudiant et Direction)
export default function NotificationsPage({ role, titre = 'Centre de notifications', sous = 'Toutes les informations relatives à vos demandes et à votre compte.' }) {
  const { notifications, markAllRead } = useStage();
  const toast = useToast();
  const liste = notifications.filter((n) => n.role === role).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <PageHead title={titre} subtitle={sous}>
        <button className="btn btn-secondary" onClick={() => markAllRead().catch((e) => toast(e.message))}>Tout marquer comme lu</button>
      </PageHead>
      <section className="card">
        <h2>Récentes</h2>
        {liste.length === 0 && <p className="empty">Aucune notification.</p>}
        {liste.map((n) => (
          <div key={n.id} className={`list-item ${n.lu ? '' : 'unread'}`}>
            <span className={`ic tone-${n.type}`}><Icon name={ICONES[n.type] || 'bell'} /></span>
            <div><b>{n.titre}</b><p className="muted">{n.texte}</p><span className="small muted">{fmtDateTime(n.date)}</span></div>
          </div>
        ))}
      </section>
    </>
  );
}
