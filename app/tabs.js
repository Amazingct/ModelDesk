const list = document.getElementById('tabs');
const action = (name, id) => window.tabBar.action(name, id).catch(error => console.error(error.message));
document.getElementById('new').onclick = () => action('new');
const rows = new Map();
function createRow(id) {
  const row = document.createElement('div');
  const button = document.createElement('button');
  const label = document.createElement('span');
  const close = document.createElement('button');
  button.append(label);
  button.setAttribute('role', 'tab');
  button.onclick = () => action('focus', id);
  button.onkeydown = event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const ids = [...rows.keys()];
    action('focus', ids[(ids.indexOf(id) + (event.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length]);
  };
  close.className = 'close';
  close.textContent = '×';
  close.onclick = () => action('close', id);
  row.append(button, close);
  list.append(row);
  const item = { row, button, close, label };
  rows.set(id, item);
  return item;
}
window.tabBar.onChange(tabs => {
  for (const [id, item] of rows) {
    if (!tabs.some(tab => tab.id === id)) { item.row.remove(); rows.delete(id); }
  }
  for (const tab of tabs) {
    const { row, button, close, label } = rows.get(tab.id) || createRow(tab.id);
    const selected = tab.active && !row.classList.contains('active');
    row.dataset.kind = tab.kind;
    row.className = 'project' + (tab.active ? ' active' : '') + (tab.busy ? ' busy' : '');
    label.textContent = tab.title + (tab.dirty ? ' •' : '');
    button.title = [tab.label, tab.folder || tab.title, tab.id].filter(Boolean).join(' · ');
    button.setAttribute('aria-selected', String(tab.active));
    button.tabIndex = tab.active ? 0 : -1;
    close.setAttribute('aria-label', 'Close ' + tab.title);
    close.title = 'Close tab (⌘W)';
    if (selected) row.scrollIntoView({ inline: 'nearest' });
  }
});
