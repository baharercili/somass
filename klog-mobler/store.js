(() => {
  'use strict';

  // Enter the real myshopify.com domain and numeric product-variant IDs, keyed by catalog ID.
  const shopify = { domain: '', variants: {} };
  const groups = {
    shelf: { label: 'Kitaplıklar', singular: 'Kitaplık' },
    table: { label: 'Sehpalar', singular: 'Sehpa' },
    seat: { label: 'Oturma', singular: 'Bank' }
  };
  const products = [
    ['01-Ollie', 'Holm', 'shelf', '#d8e1eb', 'Kobalt mavisi oval raflar, iki ince kolon arasında yükseliyor.'],
    ['02-Pillar', 'Søjlen', 'shelf', '#e3e1d9', 'Gece mavisi eliptik rafları arkadaki tek bir kolon taşıyor.'],
    ['03-Siyah-Kenarli-Kule', 'Kanttårn', 'shelf', '#e1ddd7', 'Antrasit kenarlar, bal sarısı rafların çizgisini belirginleştiriyor.'],
    ['04-Billie', 'Drejeskive', 'shelf', '#dfe3cf', 'Kare raflar merkezdeki mil etrafında farklı yönlere açılıyor.'],
    ['05-Mikaela', 'Eng', 'shelf', '#e7e2d7', 'Adaçayı tonundaki çelik rafları dört ince dikme bir arada tutuyor.'],
    ['06-Camille-Wave', 'Havbølge', 'shelf', '#cedde8', 'Okyanus mavisi raflar, dalgalı bir arka panelin çizgisini takip ediyor.'],
    ['07-Kivrimli-Mavi-Kitaplik', 'Blå Bølge', 'shelf', '#dbe0d3', 'Eğimli raflar ve lacivert kobalt rengi kitaplığın profilini tanımlıyor.'],
    ['08-Cemberli-Fume-Sehpa', 'Røgring', 'table', '#e3ded4', 'Yükseltilmiş antrasit çember, koyu füme cam tablayı çevreliyor.'],
    ['09-Konik-Fume-Sehpa', 'Keglen', 'table', '#dedfdd', 'İnce cam tablanın altında füme levhalar grafit bir koniyle buluşuyor.'],
    ['10-Oval-Bank', 'Ovalen', 'seat', '#dfe2da', 'Soluk sarı ahşap oturağın yuvarlak uçları iki geniş ayakta tekrarlanıyor.'],
    ['11-Mavi-Panel-Sehpa', 'Blåt Blad', 'table', '#e6e0d6', 'Açık mavi, yuvarlak tablayı geçme bir kayıtla birleşen iki panel taşıyor.'],
    ['12-Zeytin-Kanat-Sehpa', 'Olivenvinge', 'table', '#dfdfc9', 'Zeytin yeşili dört kanat, dairesel tablanın altında açılıyor.'],
    ['13-Mavi-Iki-Tablali-Sehpa', 'Dobbeltlag', 'table', '#d9e0e9', 'Kobalt mavisi iki daire, üstte bir tabla ve altta açık bir raf oluşturuyor.'],
    ['14-Kemer-Ayakli-Bank', 'Buebro', 'seat', '#e4d8c6', 'Huş kaplamalı oval oturağı kemer açıklıklı iki ayak taşıyor.'],
    ['15-Yesil-Kemerli-Tabure', 'Skovbue', 'seat', '#d9dfd1', 'Orman yeşili iki kemer, yuvarlak oturağın altında kesişiyor.']
  ].map(([file, name, group, color, description]) => {
    const id = file.slice(0, 2);
    return {
      id, name, group, color, description,
      type: id === '15' ? 'Tabure' : groups[group].singular,
      model: './assets/models/' + file + '.glb',
      poster: './assets/posters/' + id + '.png'
    };
  });

  const byId = new Map(products.map(product => [product.id, product]));
  const by = id => document.getElementById(id);
  const detail = by('detail');
  const cart = by('cart');
  const featureSelections = ['06', '12', '14'];
  let slide = 0;
  let liveFeature = false;
  let activeProduct;
  let filter = 'all';
  const storageKey = 'klog-mobler.cart.v1';

  function element(tag, className, label) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (label) node.textContent = label;
    return node;
  }

  function readCart() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return Object.fromEntries(Object.entries(saved).filter(([id, qty]) => byId.has(id) && Number.isInteger(qty) && qty > 0 && qty < 100));
    } catch { return {}; }
  }

  let quantities = readCart();

  function saveCart() {
    try { localStorage.setItem(storageKey, JSON.stringify(quantities)); } catch {}
    updateCount();
  }

  function updateCount() {
    by('cart-count').textContent = Object.values(quantities).reduce((sum, qty) => sum + qty, 0);
  }

  function viewerFor(product) {
    const viewer = element('klog-viewer');
    viewer.setAttribute('alt', product.name + ' ' + product.type.toLocaleLowerCase('tr') + ' modeli');
    viewer.setAttribute('poster', product.poster);
    viewer.setAttribute('src', product.model);
    viewer.style.setProperty('--viewer-background', product.color);
    return viewer;
  }

  function picture(product, eager = false) {
    const img = element('img');
    img.alt = product.name + ' ' + product.type.toLocaleLowerCase('tr');
    img.loading = eager ? 'eager' : 'lazy';
    img.decoding = 'async';
    img.src = product.poster;
    return img;
  }

  function renderStage() {
    const product = byId.get(featureSelections[slide]);
    const stage = by('feature-stage');
    by('feature-art').classList.toggle('live', liveFeature);
    const toggle = by('activate-viewer');
    toggle.querySelector('span').textContent = liveFeature ? 'Ürün görseline dön' : '3D görünümü aç';
    toggle.setAttribute('aria-pressed', String(liveFeature));
    if (liveFeature) {
      stage.replaceChildren(viewerFor(product));
      return;
    }
    const img = picture(product, true);
    img.fetchPriority = 'high';
    img.onerror = () => {
      if (!img.isConnected) return;
      liveFeature = true;
      renderStage();
    };
    stage.replaceChildren(img);
  }

  function feature() {
    const product = byId.get(featureSelections[slide]);
    by('feature-name').textContent = product.name;
    by('feature-kind').textContent = product.type;
    by('feature-desc').textContent = product.description;
    by('feature-art').style.setProperty('--stage-color', product.color);
    [...by('slide-marks').children].forEach((dot, i) => dot.classList.toggle('active', i === slide));
    liveFeature = false;
    renderStage();
  }

  for (const id of featureSelections) by('slide-marks').append(element('i'));
  by('feature-prev').onclick = () => { slide = (slide + featureSelections.length - 1) % featureSelections.length; feature(); };
  by('feature-next').onclick = () => { slide = (slide + 1) % featureSelections.length; feature(); };
  by('activate-viewer').onclick = () => { liveFeature = !liveFeature; renderStage(); };
  by('feature-open').onclick = () => openProduct(featureSelections[slide]);

  function renderGrid() {
    const result = products.filter(product => filter === 'all' || product.group === filter);
    const cards = result.map(product => {
      const card = element('button', 'card');
      card.setAttribute('aria-label', product.name + ' — ' + product.type + ' detayları');
      card.setAttribute('aria-haspopup', 'dialog');
      card.onclick = () => openProduct(product.id);
      const visual = element('span', 'card-art');
      visual.style.setProperty('--tone', product.color);
      const img = picture(product);
      img.alt = '';
      img.onerror = () => visual.replaceChildren(element('span', 'empty-poster', '3D modeli incele'));
      visual.append(img);
      const info = element('span', 'card-info');
      const name = element('span', 'card-title', product.name);
      name.lang = 'da';
      info.append(name, element('span', 'card-kind', product.type), element('span', 'card-link', 'İncele'));
      card.append(visual, info);
      return card;
    });
    by('products').replaceChildren(...cards);
    by('result-count').textContent = result.length + ' ürün';
    for (const button of by('filters').children) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  }

  for (const [key, label] of [['all', 'Tümü'], ...Object.entries(groups).map(([key, group]) => [key, group.label])]) {
    const button = element('button', '', label);
    button.dataset.filter = key;
    button.onclick = () => { filter = key; renderGrid(); };
    by('filters').append(button);
  }

  function openProduct(id) {
    const product = byId.get(id);
    if (!product) return;
    if (liveFeature) { liveFeature = false; renderStage(); }
    activeProduct = product;
    by('detail-name').textContent = product.name;
    by('detail-kind').textContent = product.type;
    by('detail-desc').textContent = product.description;
    by('detail-note').textContent = 'Modeli döndürmek için sürükleyin. Yakınlaştırmak için + düğmesini kullanın.';
    by('detail-stage').style.setProperty('--tone', product.color);
    by('detail-stage').replaceChildren(viewerFor(product));
    by('add-cart').textContent = 'Sepete ekle';
    detail.showModal();
  }

  by('add-cart').onclick = () => {
    if (!activeProduct) return;
    const id = activeProduct.id;
    quantities[id] = Math.min(99, (quantities[id] || 0) + 1);
    saveCart();
    by('add-cart').textContent = 'Sepete ekle (' + quantities[id] + ')';
    by('detail-note').textContent = activeProduct.name + ' sepetinizde. Sepetteki adet: ' + quantities[id] + '.';
  };

  function checkoutUrl() {
    // Shopify cart permalinks accept a comma-separated list of variant:quantity pairs.
    const domain = shopify.domain.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)) return null;
    const ids = Object.keys(quantities);
    if (!ids.length || ids.some(id => !/^[1-9]\d*$/.test(String(shopify.variants[id] || '')))) return null;
    const items = ids.map(id => shopify.variants[id] + ':' + quantities[id]).join(',');
    return 'https://' + domain + '/cart/' + items;
  }

  function renderCart(focus) {
    const rows = [];
    for (const [id, qty] of Object.entries(quantities)) {
      const product = byId.get(id);
      const row = element('div', 'cart-row');
      row.style.setProperty('--tone', product.color);
      const preview = picture(product, true);
      preview.alt = '';
      const content = element('div');
      const name = element('span', 'cart-line-name', product.name);
      name.lang = 'da';
      const controls = element('div', 'qty');
      function change(label, title, delta, suffix) {
        const button = element('button', suffix === 'remove' ? 'remove' : '', label);
        button.id = 'qty-' + id + '-' + suffix;
        button.setAttribute('aria-label', product.name + ' ' + title);
        button.onclick = () => {
          const next = Math.max(0, Math.min(99, quantities[id] + delta));
          if (next) quantities[id] = next;
          else delete quantities[id];
          saveCart();
          renderCart(button.id);
        };
        return button;
      }
      const quantity = element('span', '', String(qty));
      quantity.setAttribute('aria-label', qty + ' adet');
      controls.append(change('−', 'adedini azalt', -1, 'minus'), quantity, change('+', 'adedini artır', 1, 'plus'), change('Kaldır', 'ürününü sepetten kaldır', -99, 'remove'));
      content.append(name, controls);
      row.append(preview, content);
      rows.push(row);
    }

    by('cart-lines').replaceChildren(...rows);
    const footer = by('cart-footer');
    footer.replaceChildren();
    if (!rows.length) {
      by('cart-lines').append(element('p', 'cart-empty', 'Sepetiniz boş.'));
      const explore = element('a', 'cart-continue', 'Koleksiyona göz at');
      explore.href = '#koleksiyon';
      explore.onclick = () => cart.close();
      footer.append(explore);
    } else {
      const checkout = checkoutUrl();
      if (checkout) {
        const buy = element('a', 'cart-continue', 'Shopify ile ödemeye geç');
        buy.href = checkout;
        footer.append(buy);
      } else {
        footer.append(element('p', 'cart-detail', 'Bu koleksiyon henüz satışa açılmadı. Sepetiniz bu tarayıcıda saklanır.'));
      }
    }
    if (focus) (by(focus) || cart.querySelector('.qty button, .cart-continue, .close')).focus();
  }

  function openCart() {
    if (detail.open) detail.close();
    renderCart();
    cart.showModal();
  }

  by('show-cart').onclick = openCart;
  by('detail-cart').onclick = openCart;
  detail.addEventListener('close', () => by('detail-stage').replaceChildren());
  for (const dialog of [detail, cart]) {
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  }
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    quantities = readCart();
    updateCount();
    if (cart.open) renderCart();
  });
  feature();
  renderGrid();
  updateCount();
})();
