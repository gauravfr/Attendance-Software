const enhance = root => {
  root.querySelectorAll('table').forEach(table => {
    if (!table.hasAttribute('role')) table.setAttribute('role', 'table');
    table.querySelectorAll('thead th').forEach(cell => cell.setAttribute('scope', 'col'));
  });

  root.querySelectorAll('dialog').forEach(dialog => {
    if (!dialog.hasAttribute('aria-modal')) dialog.setAttribute('aria-modal', 'true');
    if (!dialog.hasAttribute('role')) dialog.setAttribute('role', 'dialog');
  });

  root.querySelectorAll('button:not([aria-label])').forEach(button => {
    const visibleText = button.textContent.trim();
    if (visibleText === '×') button.setAttribute('aria-label', 'Close dialog');
  });

  root.querySelectorAll('.table-scroll').forEach(region => {
    if (!region.hasAttribute('tabindex')) region.tabIndex = 0;
    if (!region.hasAttribute('aria-label')) region.setAttribute('aria-label', 'Scrollable data table');
  });
};

let frame;
const observer = new MutationObserver(records => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => records.forEach(record => {
    record.addedNodes.forEach(node => {
      if (node.nodeType === Node.ELEMENT_NODE) enhance(node);
    });
  }));
});

enhance(document);
observer.observe(document.body, { childList: true, subtree: true });

document.addEventListener('click', event => {
  const dialog = event.target.closest('dialog');
  if (dialog && event.target === dialog) dialog.close();
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const openDialog = document.querySelector('dialog[open]');
  if (openDialog) openDialog.close();
});
