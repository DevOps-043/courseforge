'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CircleHelp, X } from 'lucide-react';
import { getServerWorkflowIdentitySnapshot, getWorkflowIdentitySnapshot, subscribeWorkflowIdentity } from './workflow-identity';
import { dismissAllWorkflowNotices, dismissWorkflowNotice, getServerWorkflowNoticesSnapshot, getWorkflowNoticesSnapshot, subscribeWorkflowNoticeAdditions, subscribeWorkflowNotices } from './workflow-notices';
import { observeWorkflowDialogHost } from './workflow-dialog-host';
import styles from './workflow-notifications.module.css';

export function WorkflowNotifications() {
  const notices = useSyncExternalStore(subscribeWorkflowNotices, getWorkflowNoticesSnapshot, getServerWorkflowNoticesSnapshot);
  const identity = useSyncExternalStore(subscribeWorkflowIdentity, getWorkflowIdentitySnapshot, getServerWorkflowIdentitySnapshot);
  const [announcements, setAnnouncements] = useState<{serial: number; generation: number; layer: number; text: string}[]>([]);
  const [host, setHost] = useState<HTMLDialogElement | null>(null);
  const layer = useRef(0);
  const region = useRef<HTMLDivElement>(null);
  const visible = Boolean(identity && notices.length);
  useEffect(() => observeWorkflowDialogHost(dialog => { layer.current += 1; setAnnouncements([]); setHost(dialog); }), []);
  useEffect(() => subscribeWorkflowNoticeAdditions(notice => {
    const generation = getWorkflowIdentitySnapshot()?.generation;
    const currentLayer = layer.current;
    if (generation !== undefined) setAnnouncements(previous => [...previous.filter(item => item.generation === generation && item.layer === currentLayer), {serial:notice.serial, generation, layer:currentLayer, text:`${notice.kind === 'failure' ? 'Error' : 'Resultado sin confirmar'}. ${notice.flow}. ${notice.operation}. ${notice.resource.title}. ${notice.message}`}]);
  }), []);
  useEffect(() => subscribeWorkflowIdentity(() => { if (!getWorkflowIdentitySnapshot()) setAnnouncements([]); }), []);
  useEffect(() => {
    if (visible && region.current?.isConnected) region.current.showPopover?.();
  }, [visible, host]);

  const panel = visible ? <div ref={region} popover="manual" className={styles.panel} role="region" aria-label="Avisos del espacio de trabajo">
    <header className={styles.header}><h2>Avisos pendientes ({notices.length})</h2>
      <button type="button" onClick={dismissAllWorkflowNotices}>Cerrar todos</button></header>
    <ul className={styles.list}>
      {notices.map(notice => <li key={`${notice.key}:${notice.serial}`} className={styles.card} data-kind={notice.kind}>
        {notice.kind === 'failure' ? <AlertCircle size={20} aria-hidden="true" /> : <CircleHelp size={20} aria-hidden="true" />}
        <div className={styles.content}>
          <p className={styles.kind}>{notice.kind === 'failure' ? 'Error' : 'Resultado sin confirmar'} <span aria-label={`${notice.count} ocurrencias`}>×{notice.count}</span></p>
          <h3>{notice.flow} · {notice.operation}</h3>
          <p className={styles.resource}>{notice.resource.title}</p>
          <p>{notice.message}</p>
          {notice.reference && <p className={styles.reference}>Referencia: {notice.reference}</p>}
        </div>
        <button type="button" className={styles.close} aria-label={`Cerrar aviso de ${notice.resource.title}: ${notice.operation}`}
          onClick={() => dismissWorkflowNotice(notice.key)}><X size={18} aria-hidden="true" /></button>
      </li>)}
    </ul>
  </div> : null;
  return typeof document !== 'undefined' && identity ? createPortal(<>
    <div className={styles.live} aria-live="polite" aria-relevant="additions" aria-atomic="false">{announcements.filter(item => item.generation === identity.generation).map(item => <span key={item.serial}>{item.text}</span>)}</div>
    {panel}
  </>, host?.isConnected && host.open ? host : document.body) : null;
}
