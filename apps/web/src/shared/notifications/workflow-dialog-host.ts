/** Sigue aperturas reales, no el orden DOM. No modifica métodos nativos. */
export function observeWorkflowDialogHost(onChange: (dialog: HTMLDialogElement | null) => void) {
  const opened: HTMLDialogElement[] = [];
  let current: HTMLDialogElement | null = null;
  const refresh = () => {
    const active = opened.filter(dialog => dialog.isConnected && dialog.open && dialog.matches(':modal'));
    const next = active.at(-1) ?? null;
    if (next !== current) { current = next; onChange(next); }
  };
  const opening = (event: Event) => {
    if (!(event.target instanceof HTMLDialogElement)) return;
    const dialog = event.target;
    const toggle = event as ToggleEvent;
    if (toggle.newState === 'open' && (event.type === 'beforetoggle' || !opened.includes(dialog))) {
      const index = opened.indexOf(dialog);
      if (index >= 0) opened.splice(index, 1);
      opened.push(dialog);
    }
    queueMicrotask(refresh);
  };
  const sync = (records: MutationRecord[]) => {
    for (const record of records) {
      if (record.type === 'attributes' && record.target instanceof HTMLDialogElement && record.target.open && !opened.includes(record.target)) opened.push(record.target);
    }
    refresh();
  };
  document.querySelectorAll<HTMLDialogElement>('dialog:modal').forEach(dialog => opened.push(dialog));
  // Si el host se monta con un modal ya abierto, el foco identifica la capa actual.
  const focused = document.activeElement?.closest('dialog');
  if (focused instanceof HTMLDialogElement && opened.includes(focused)) {
    opened.splice(opened.indexOf(focused), 1); opened.push(focused);
  }
  const observer = new MutationObserver(sync);
  observer.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['open']});
  document.addEventListener('beforetoggle', opening, true);
  document.addEventListener('toggle', opening, true);
  refresh();
  return () => {
    observer.disconnect();
    document.removeEventListener('beforetoggle', opening, true);
    document.removeEventListener('toggle', opening, true);
  };
}
