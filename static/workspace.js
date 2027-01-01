// Keep the main editing workspace focused on everyday tools. The secondary
// menu uses the original handlers, so shortcuts, history and agent operations
// are exactly the same as before.
(() => {
  'use strict';
  const toolbar = document.querySelector('#top .tools');
  if (!toolbar) return;
  const secondary = [
    ['[data-add="polygon"]', 'Polygon', 'Shapes'],
    ['[data-add="star"]', 'Star', 'Shapes'],
    ['[data-add="arc"]', 'Arc', 'Shapes'],
    ['[data-add="figure"]', 'Pose a figure', 'Advanced'],
    ['[data-add="adjust"]', 'Adjustment layer', 'Advanced'],
    ['#typeStudio', 'Title & kinetic text templates…', 'Advanced'],
  ].map(([selector, label, group]) => ({ button: toolbar.querySelector(selector), label, group })).filter(x => x.button);
  for (const {button} of secondary) button.classList.add('workspace-secondary');
  const plainText = toolbar.querySelector('[data-add="text"]');
  if (plainText) {
    plainText.classList.add('workspace-text');
    plainText.setAttribute('aria-label', 'Add text');
    const label = document.createElement('span'); label.className = 'workspace-text-label'; label.textContent = 'Text';
    plainText.append(label);
  }
  const more = document.createElement('button');
  more.type = 'button'; more.id = 'workspaceMore'; more.className = 'tool workspace-more'; more.setAttribute('aria-label', 'More creative tools'); more.setAttribute('aria-haspopup', 'menu');
  more.innerHTML = '<svg class="ico" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="13" cy="8" r="1.3"/></svg><span>More</span>';
  toolbar.append(more);
  const screenSearch = () => {
    palette();
    const input = document.querySelector('.palette input');
    if (!input) return;
    input.value = 'screen'; input.dispatchEvent(new Event('input', {bubbles: true}));
  };
  more.addEventListener('click', () => {
    UI.menu(more, [
      ...secondary.map(({label, group}, i) => ({value: String(i), label, group})),
      {value: 'prototype', label: 'Prototype / device screens…', group: 'Advanced'},
      {value: 'search', label: 'Search all commands…', group: 'Commands'},
    ], null, value => {
      if (value === 'prototype') { setTimeout(screenSearch, 0); return; }
      if (value === 'search') { setTimeout(palette, 0); return; }
      secondary[Number(value)]?.button.click();
    });
  });
  // Actual app/screens remain usable in a Video project; a plain film or
  // animation does not need a prototype preview or interaction inspector.
  const update = () => {
    const hasPrototype = (S.layers || []).some(L => L.screen || L.proto?.length);
    document.body.classList.toggle('workspace-film', (S.mode || 'video') === 'video' && !hasPrototype);
  };
  const previous = renderLayers;
  renderLayers = function (...args) { const result = previous.apply(this, args); update(); return result; };
  document.body.classList.add('compact-workspace');
  update();
})();
