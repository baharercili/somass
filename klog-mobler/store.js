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
    ['01-Ollie', 'Holm', 'shelf', 'Kobalt mavisi oval raflar, iki ince kolon arasında yükseliyor.'],
    ['02-Pillar', 'Søjlen', 'shelf', 'Gece mavisi eliptik rafları arkadaki tek bir kolon taşıyor.'],
    ['03-Siyah-Kenarli-Kule', 'Kanttårn', 'shelf', 'Antrasit kenarlar, bal sarısı rafların çizgisini belirginleştiriyor.'],
    ['04-Billie', 'Drejeskive', 'shelf', 'Kare raflar merkezdeki mil etrafında farklı yönlere açılıyor.'],
    ['05-Mikaela', 'Eng', 'shelf', 'Adaçayı tonundaki çelik rafları dört ince dikme bir arada tutuyor.'],
    ['06-Camille-Wave', 'Havbølge', 'shelf', 'Okyanus mavisi raflar, dalgalı bir arka panelin çizgisini takip ediyor.'],
    ['07-Kivrimli-Mavi-Kitaplik', 'Blå Bølge', 'shelf', 'Dört yatay raf, lacivert kobalt tonundaki dalgalı arka panellerle birleşiyor.'],
    ['08-Cemberli-Fume-Sehpa', 'Røgring', 'table', 'Yükseltilmiş antrasit çember, koyu füme cam tablayı çevreliyor.'],
    ['09-Konik-Fume-Sehpa', 'Keglen', 'table', 'İnce cam tablanın altında füme levhalar grafit bir koniyle buluşuyor.'],
    ['10-Oval-Bank', 'Ovalen', 'seat', 'Soluk sarı ahşap oturağın yuvarlak uçları iki geniş ayakta tekrarlanıyor.'],
    ['11-Mavi-Panel-Sehpa', 'Blåt Blad', 'table', 'Açık mavi, yuvarlak tablayı geçme bir kayıtla birleşen iki panel taşıyor.'],
    ['12-Zeytin-Kanat-Sehpa', 'Olivenvinge', 'table', 'Zeytin yeşili dört kanat, dairesel tablanın altında açılıyor.'],
    ['13-Mavi-Iki-Tablali-Sehpa', 'Dobbeltlag', 'table', 'Kobalt mavisi iki daire, üstte bir tabla ve altta açık bir raf oluşturuyor.'],
    ['14-Kemer-Ayakli-Bank', 'Buebro', 'seat', 'Huş kaplamalı oval oturağı kemer açıklıklı iki ayak taşıyor.'],
    ['15-Yesil-Kemerli-Tabure', 'Skovbue', 'seat', 'Orman yeşili iki kemer, yuvarlak oturağın altında kesişiyor.']
  ].map(([file, name, group, description]) => {
    const id = file.slice(0, 2);
    return {
      id, name, group, description,
      type: id === '15' ? 'Tabure' : groups[group].singular,
      model: './assets/models/' + file + '.glb',
      poster: './assets/posters/' + id + '.png',
      photo: './assets/studio/' + id + '.jpg',
      detailPhoto: ['07', '08', '14'].includes(id) ? './assets/studio/' + id + '-detail.jpg' : null
    };
  });

  const byId = new Map(products.map(product => [product.id, product]));
  const by = id => document.getElementById(id);
  const detail = by('detail');
  const cart = by('cart');
  const storageKey = 'klog-mobler.cart.v1';
  const finishes = [
    ['Kobalt mavisi', '#2643b5'], ['Gece mavisi', '#243c50'], ['Bal sarısı ve antrasit', '#c89a48'],
    ['Anason sarısı', '#c0b044'], ['Adaçayı', '#b9bda2'], ['Okyanus mavisi', '#28628c'],
    ['Lacivert kobalt', '#293668'], ['Füme cam', '#5a5654'], ['Füme cam', '#534f50'],
    ['Soluk sarı ahşap', '#cfb98c'], ['Açık mavi', '#6493a7'], ['Zeytin yeşili', '#597044'],
    ['Kobalt mavisi', '#2549b8'], ['Doğal huş', '#ddc39e'], ['Orman yeşili', '#115337']
  ];
  const iconPaths = {
    back: 'M19 12H5m6-6-6 6 6 6',
    arrow: 'M4 12h15m-6-6 6 6-6 6',
    bag: 'M5 7h14l1 13H4L5 7Zm4 2V6a3 3 0 0 1 6 0v3',
    cube: 'm12 2 8.6 4.8v10.4L12 22l-8.6-4.8V6.8L12 2Zm0 9.7 8.6-4.9M12 11.7 3.4 6.8M12 11.7V22',
    expand: 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    close: 'm6 6 12 12M18 6 6 18'
  };
  const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" aria-hidden="true"><path d="' + iconPaths[name] + '"/></svg>';
  let filter = 'all';
  let activeProduct;
  let quantity = 1;
  let showroom;
  let returnFocus;

  detail.classList.add('shop-dialog', 'product-dialog');
  cart.classList.add('shop-dialog', 'bag-dialog');
  detail.setAttribute('aria-labelledby', 'detail-name');
  cart.setAttribute('aria-labelledby', 'cart-title');
  detail.innerHTML = `
    <div class="pd-header">
      <button type="button" class="shop-back" data-close autofocus>${icon('back')} Geri</button>
      <button type="button" id="detail-cart" class="shop-cart-link" aria-haspopup="dialog">${icon('bag')} Sepet <span id="detail-count"></span></button>
    </div>
    <div class="pd-body">
      <div class="pd-gallery">
        <div class="pd-stage" id="detail-stage"></div>
        <div class="pd-thumbs" id="detail-thumbs" role="group" aria-label="Ürün görünümleri"></div>
      </div>
      <div class="pd-summary">
        <p class="pd-kind" id="detail-kind"></p>
        <h2 id="detail-name" lang="da"></h2>
        <p id="detail-desc"></p>
        <div class="pd-spec"><span>Renk</span><span><i id="detail-swatch"></i><span id="detail-finish"></span></span></div>
        <div class="pd-spec pd-quantity"><span>Adet</span><div class="shop-stepper" role="group" aria-label="Eklenecek adet">
          <button type="button" id="detail-minus" aria-label="Eklenecek adedi azalt">${icon('minus')}</button>
          <output id="detail-qty" aria-live="polite">1</output>
          <button type="button" id="detail-plus" aria-label="Eklenecek adedi artır">${icon('plus')}</button>
        </div></div>
        <button type="button" id="add-cart" class="shop-action"><span>Sepete ekle</span>${icon('plus')}</button>
      </div>
    </div>`;
  cart.innerHTML = `
    <div class="bag-head"><h2 id="cart-title">Sepetim <span id="bag-count"></span></h2>
      <button type="button" class="shop-close" data-close autofocus aria-label="Sepeti kapat">${icon('close')}</button></div>
    <div class="bag-items" id="cart-lines"></div>
    <div class="bag-footer" id="cart-footer"></div>
    <span class="shop-sr" id="bag-status" role="status"></span>`;

  function action(className, label, handler) {
    const button = element('button', className, label);
    button.type = 'button';
    button.onclick = handler;
    return button;
  }

  function addProduct(product, count = 1) {
    quantities[product.id] = Math.min(99, (quantities[product.id] || 0) + count);
    saveCart();
  }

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
    const count = Object.values(quantities).reduce((sum, qty) => sum + qty, 0);
    by('cart-count').textContent = count;
    by('detail-count').textContent = '(' + count + ')';
    by('bag-count').textContent = '(' + count + ')';
  }

  function viewerFor(product) {
    const viewer = element('klog-viewer');
    viewer.setAttribute('alt', product.name + ' ' + product.type.toLocaleLowerCase('tr') + ' modeli');
    viewer.setAttribute('poster', product.poster);
    viewer.setAttribute('src', product.model);
    viewer.style.setProperty('--viewer-background', 'var(--showroom-bg)');
    return viewer;
  }

  function picture(product, eager = false, source = product.photo) {
    const img = element('img');
    img.alt = product.name + ' ' + product.type.toLocaleLowerCase('tr');
    img.loading = eager ? 'eager' : 'lazy';
    img.decoding = 'async';
    img.src = source;
    return img;
  }

  function renderGrid() {
    const result = products.filter(product => filter === 'all' || product.group === filter);
    const cards = result.map(product => {
      const card = element('button', 'card');
      card.setAttribute('aria-label', product.name + ' — ' + product.type + ' detayları');
      card.setAttribute('aria-haspopup', 'dialog');
      card.type = 'button';
      card.dataset.productId = product.id;
      card.onclick = () => openProduct(product);
      const visual = element('span', 'card-art');
      const img = picture(product);
      img.alt = '';
      img.onerror = () => visual.replaceChildren(element('span', 'empty-poster', '3D modeli incele'));
      visual.append(img, element('span', 'card-index', product.id));
      const info = element('span', 'card-info');
      const name = element('span', 'card-title', product.name);
      name.lang = 'da';
      info.append(name, element('span', 'card-kind', product.type), element('span', 'card-link', '↗'));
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

  function checkoutUrl() {
    // Shopify cart permalinks accept a comma-separated list of variant:quantity pairs.
    const domain = shopify.domain.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)) return null;
    const ids = Object.keys(quantities);
    if (!ids.length || ids.some(id => !/^[1-9]\d*$/.test(String(shopify.variants[id] || '')))) return null;
    const items = ids.map(id => shopify.variants[id] + ':' + quantities[id]).join(',');
    return 'https://' + domain + '/cart/' + items;
  }


  function openDialog(next) {
    const other = next === detail ? cart : detail;
    if (!other.open && !next.open) returnFocus = document.activeElement;
    showroom?.pause();
    if (other.open) other.close();
    if (!next.open) next.showModal();
    next.scrollTop = 0;
  }

  function closeToCollection() {
    returnFocus = null;
    cart.close();
    const target = by('koleksiyon');
    target.setAttribute('tabindex', '-1');
    target.focus({preventScroll: true});
    target.scrollIntoView({block: 'start'});
  }

  function renderQuantity() {
    const available = Math.max(0, 99 - (quantities[activeProduct.id] || 0));
    quantity = available ? Math.max(1, Math.min(quantity, available)) : 0;
    by('detail-minus').disabled = quantity < 2;
    by('detail-plus').disabled = quantity >= available;
    by('detail-qty').textContent = String(quantity);
    by('add-cart').disabled = !available;
    by('add-cart').querySelector('span').textContent = available ? 'Sepete ekle' : 'Sepetinizde 99 adet var';
  }

  function showGallery(mode) {
    const product = activeProduct;
    const stage = by('detail-stage');
    stage.dataset.mode = mode;
    for (const item of by('detail-thumbs').children) item.setAttribute('aria-pressed', String(item.dataset.mode === mode));
    if (mode === 'model') {
      stage.replaceChildren(viewerFor(product));
    } else {
      const detail = mode === 'closeup' && product.detailPhoto;
      const image = picture(product, true, detail || product.photo);
      if (mode === 'closeup') {
        image.alt += detail ? ', malzeme detayı' : ', yakın plan';
        if (!detail) image.classList.add('pd-enlarged');
      }
      const toggle = action('pd-open-viewer', '', () => {
        showGallery('model');
        by('detail-thumbs').querySelector('[data-mode="model"]').focus();
      });
      toggle.innerHTML = icon('cube') + '<span>3D incele</span>';
      stage.replaceChildren(image, toggle);
    }
  }

  function openProduct(product) {
    activeProduct = product;
    quantity = 1;
    by('detail-name').textContent = product.name;
    by('detail-kind').textContent = product.type;
    by('detail-desc').textContent = product.description;
    const [finish, color] = finishes[Number(product.id) - 1];
    by('detail-swatch').style.backgroundColor = color;
    by('detail-finish').textContent = finish;
    const thumbs = [['poster', 'Ürün görseli'], ['closeup', product.detailPhoto ? 'Malzeme detayı' : 'Fotoğrafı yakınlaştır'], ['model', '3D görünüm']].map(([key, label]) => {
      const button = action('pd-thumb', '', () => showGallery(key));
      button.dataset.mode = key;
      button.title = label;
      button.setAttribute('aria-label', label);
      if (key === 'model') {
        button.innerHTML = icon('cube') + '<span>3D</span>';
      } else {
        const image = picture(product, true, key === 'closeup' && product.detailPhoto || product.photo);
        if (key === 'closeup' && !product.detailPhoto) image.classList.add('pd-enlarged');
        image.alt = '';
        button.append(image);
        if (key === 'closeup') button.insertAdjacentHTML('beforeend', icon('expand'));
      }
      return button;
    });
    by('detail-thumbs').replaceChildren(...thumbs);
    renderQuantity();
    showGallery('poster');
    openDialog(detail);
  }

  by('detail-minus').onclick = () => { quantity--; renderQuantity(); };
  by('detail-plus').onclick = () => { quantity++; renderQuantity(); };
  by('add-cart').onclick = () => { addProduct(activeProduct, quantity); openCart(); };

  function cartLine(product, count) {
    const row = element('article', 'bag-row');
    const img = picture(product, true);
    img.alt = '';
    const thumb = action('bag-img', '', () => openProduct(product));
    thumb.append(img);
    thumb.setAttribute('aria-label', product.name + ' detaylarını aç');
    const content = element('div', 'bag-info');
    const title = action('bag-item-name', product.name, () => openProduct(product));
    title.lang = 'da';
    const type = element('span', 'bag-type', product.type);
    const stepper = element('div', 'shop-stepper');
    stepper.setAttribute('role', 'group');
    stepper.setAttribute('aria-label', product.name + ' adedi');
    function edit(next, step) {
      if (next) quantities[product.id] = next;
      else delete quantities[product.id];
      saveCart();
      renderCart('bag-' + product.id + '-' + step);
      by('bag-status').textContent = next ? product.name + ', ' + next + ' adet.' : product.name + ' sepetten kaldırıldı.';
    }
    const minus = action('', '', () => edit(Math.max(0, count - 1), 'minus'));
    const plus = action('', '', () => edit(Math.min(99, count + 1), 'plus'));
    for (const [button, sign, label] of [[minus, 'minus', 'adedini azalt'], [plus, 'plus', 'adedini artır']]) {
      button.id = 'bag-' + product.id + '-' + sign;
      button.setAttribute('aria-label', product.name + ' ' + label);
      button.innerHTML = icon(sign);
    }
    plus.disabled = count >= 99;
    const displayedCount = element('span', '', String(count));
    displayedCount.setAttribute('aria-label', count + ' adet');
    stepper.append(minus, displayedCount, plus);
    const remove = action('bag-remove', 'Kaldır', () => edit(0, 'minus'));
    remove.setAttribute('aria-label', product.name + ' ürününü sepetten kaldır');
    content.append(type, title, stepper, remove);
    row.append(thumb, content);
    return row;
  }

  function renderCart(focusId) {
    const lines = by('cart-lines');
    const footer = by('cart-footer');
    const items = products.filter(product => quantities[product.id]);
    const url = checkoutUrl();
    lines.replaceChildren();
    footer.replaceChildren();
    if (items.length) {
      lines.append(...items.map(product => cartLine(product, quantities[product.id])));
      if (url) {
        const checkout = element('a', 'shop-action', 'Ödemeye geç');
        checkout.insertAdjacentHTML('beforeend', icon('arrow'));
        checkout.href = url;
        footer.append(checkout);
      } else {
        footer.append(element('p', 'bag-checkout-note', 'Bu koleksiyon henüz satışa açılmadı. Sepetiniz bu tarayıcıda saklanır.'));
      }
    } else {
      const empty = element('div', 'bag-empty');
      empty.innerHTML = icon('bag') + '<p>Sepetiniz boş.</p>';
      lines.append(empty);
    }
    const more = action(url ? 'bag-continue' : 'shop-action', items.length ? 'Alışverişe devam' : 'Koleksiyonu keşfet', closeToCollection);
    more.id = 'bag-continue';
    more.insertAdjacentHTML('beforeend', icon('arrow'));
    footer.append(more);
    if (focusId && cart.open) {
      const button = by(focusId);
      (button && !button.disabled ? button : lines.querySelector('.shop-stepper button') || more).focus();
    }
  }

  function openCart() {
    by('bag-status').textContent = '';
    renderCart();
    openDialog(cart);
  }

  by('show-cart').onclick = openCart;
  by('detail-cart').onclick = openCart;
  for (const dialog of [detail, cart]) {
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (dialog === detail && !detail.open) by('detail-stage').replaceChildren();
      if (!detail.open && !cart.open && returnFocus?.isConnected) {
        returnFocus.focus({preventScroll: true});
        returnFocus = null;
      }
    });
  }

  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== storageKey) return;
    quantities = readCart();
    updateCount();
    if (cart.open) renderCart(document.activeElement?.id);
    if (detail.open) renderQuantity();
  });

  function feature(selected) {
    by('featured-name').textContent = selected.name;
    by('featured-type').textContent = selected.type;
    by('featured-description').textContent = selected.description;
    by('featured-index').textContent = selected.id + ' / ' + products.length;
    by('featured-link').onclick = event => { event.preventDefault(); openProduct(selected); };
    by('featured-cart').onclick = () => { addProduct(selected); openCart(); };
  }

  renderGrid();
  updateCount();
  const linked = byId.get(new URLSearchParams(window.location.search).get('product'));
  feature(linked || byId.get('07'));
  if (window.KlogShowroom) showroom = window.KlogShowroom.mount(by('showroom-stage'), products, feature);
  if (linked) {
    showroom?.select(linked.id);
    openProduct(linked);
  }
})();
