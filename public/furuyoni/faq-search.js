(() => {
  'use strict';

  const input = document.querySelector('#faq-query');
  const clear = document.querySelector('#faq-clear');
  const status = document.querySelector('#faq-count');
  const scope = document.querySelector('#faq-scope');
  const collections = [...document.querySelectorAll('[data-collection]')];
  const normalize = text => text.normalize('NFKC').toLowerCase();
  const byId = id => document.getElementById(id);

  // Index the rendered article so the original table and future entries stay searchable.
  const entries = [...document.querySelectorAll('.faq-entry, .faq-table tbody tr')].map(node => {
    const section = node.closest('section');
    const goddess = node.closest('.faq-goddess');
    const text = [section.querySelector('h2').textContent, goddess?.dataset.keywords,
      goddess?.querySelector('h3').textContent, node.dataset.keywords, node.textContent].join(' ');
    return {node, text: normalize(text), collection: node.closest('[data-collection]').dataset.collection};
  });
  const groups = [...document.querySelectorAll('.faq-goddess, section.panel:not(#sources)')];
  const links = [...document.querySelectorAll('.faq-index a[href^="#"]')];
  const table = document.querySelector('.faq-table');
  const synonyms = [
    ['重组', '重铸', '重构', '再构成', '再構成'],
    ['焦躁', '焦燥'], ['间距', '间合', '間合'], ['王牌', '切札'],
    ['盖牌', '盖伏', '伏牌', '伏せ札'], ['聚气', '宿气', '宿し'],
    ['安歧那', '安岐那'], ['神威', '神居']
  ];
  let previouslyOpen = null;

  function filter() {
    const words = normalize(input.value).trim().split(/\s+/).filter(Boolean);
    const terms = words.map(word => synonyms.find(list => list.includes(word)) || [word]);
    if (terms.length && !previouslyOpen) {
      previouslyOpen = new Set(document.querySelectorAll('.faq-entry[open]'));
    }
    let hits = 0;
    for (const group of collections) {
      group.hidden = scope.value !== 'all' && group.dataset.collection !== scope.value;
    }
    for (const {node, text, collection} of entries) {
      node.hidden = (scope.value !== 'all' && collection !== scope.value)
        || !terms.every(options => options.some(word => text.includes(word)));
      if (!node.hidden) hits++;
      if (node.matches('details') && previouslyOpen) {
        node.open = terms.length ? !node.hidden : previouslyOpen.has(node);
      }
    }
    if (!terms.length) previouslyOpen = null;
    for (const group of groups) {
      group.hidden = !group.querySelector('.faq-entry:not([hidden]), tbody tr:not([hidden])');
    }
    const hideTable = !table.tBodies[0].querySelector('tr:not([hidden])');
    table.parentElement.hidden = hideTable;
    byId('goddess-intro').hidden = hideTable;
    for (const link of links) link.hidden = byId(link.hash.slice(1)).hidden;
    clear.disabled = !input.value;
    status.textContent = terms.length
      ? (hits ? `找到 ${hits} 条相关问答` : '没有找到相关问答。可换个关键词，或切换搜索范围。')
      : `${scope.selectedOptions[0].textContent} · 共 ${hits} 条`;
  }

  function openLinkedEntry() {
    const target = byId(location.hash.slice(1));
    const container = target?.closest('[data-collection]');
    if (!container) return;
    if (container.hidden) scope.value = container.dataset.collection;
    if (target.hidden) input.value = '';
    filter();
    if (target.matches('.faq-entry')) target.open = true;
    target.scrollIntoView();
  }

  input.addEventListener('input', filter);
  scope.addEventListener('change', filter);
  clear.addEventListener('click', () => {
    input.value = '';
    filter();
    input.focus();
  });
  window.addEventListener('hashchange', openLinkedEntry);
  byId('faq-search').hidden = false;
  filter();
  openLinkedEntry();
})();
