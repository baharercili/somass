/* Independent read-only cloud download. No editor, local draft or auth-session initialization. */
(function (g) {
  'use strict';
  const SAFE_ID = /^[A-Za-z0-9_.:-]{1,200}$/;
  function checkedConfig(config) {
    if (!config || config.mode !== 'shared' || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url || '')
      || typeof config.publishableKey !== 'string' || !config.publishableKey.startsWith('sb_publishable_')
      || !/^[a-f0-9-]{36}$/.test(config.workspaceId || '') || !/^[A-Za-z0-9_-]{1,100}$/.test(config.projectKey || '')) {
      throw Error('Ortak kayıt bağlantısı hazırlanamadı.');
    }
    return config;
  }
  function checkedBundle(row) {
    if (!row || !Number.isSafeInteger(row.revision) || row.revision < 1 || row.bundle?.format !== 'somass-design-versions'
      || row.bundle.schemaVersion !== 1 || !Array.isArray(row.bundle.versions) || !row.bundle.versions.length || row.bundle.versions.length > 30) {
      throw Error('Bulutta açılabilir bir tasarım kaydı bulunamadı.');
    }
    const ids = new Set();
    for (const entry of row.bundle.versions) {
      const plan = entry?.plan;
      if (!entry || typeof entry.id !== 'string' || !SAFE_ID.test(entry.id) || ids.has(entry.id)
        || typeof entry.name !== 'string' || entry.name.length > 80 || !plan || plan.version !== 1
        || typeof plan.name !== 'string' || !Array.isArray(plan.objects) || !Array.isArray(plan.walls) || !Array.isArray(plan.openings)
        || plan.objects.length > 2000 || plan.walls.length > 2000 || plan.openings.length > 2000) {
        throw Error('Buluttaki tasarım kaydı okunamadı.');
      }
      ids.add(entry.id);
    }
    const active = row.bundle.versions.find(entry => entry.id === row.bundle.activeId);
    if (!active) throw Error('Buluttaki açık tasarım bilgisi bulunamadı.');
    return { row, bundle: row.bundle, active };
  }
  async function readCloud(fetcher, rawConfig) {
    const config = checkedConfig(rawConfig);
    if (typeof fetcher !== 'function') throw Error('Bulut bağlantısı yüklenemedi. Sayfayı yenileyip tekrar dene.');
    const url = new URL(config.url.replace(/\/$/, '') + '/rest/v1/somass_shared_design_projects');
    url.searchParams.set('select', 'bundle,revision,updated_at');
    url.searchParams.set('project_key', 'eq.' + config.projectKey);
    url.searchParams.set('workspace_id', 'eq.' + config.workspaceId);
    const response = await fetcher(url.href, { method: 'GET', cache: 'no-store', credentials: 'omit',
      headers: { Accept: 'application/json', apikey: config.publishableKey, Authorization: 'Bearer ' + config.publishableKey } });
    let data;
    try { data = await response.json(); } catch (_) { throw Error('Buluttan geçerli bir kayıt yanıtı alınamadı.'); }
    if (!response.ok) throw Error('Ortak kayıt okunamadı (' + response.status + '): ' + String(data?.message || 'Bağlantı hatası'));
    if (!Array.isArray(data) || data.length !== 1) throw Error('Bulutta açılabilir tek bir ortak kayıt bulunamadı.');
    return checkedBundle(data[0]);
  }

  const api = { checkedConfig, checkedBundle, readCloud };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!g.document) return;
  const doc = g.document, byId = id => doc.getElementById(id);
  let found = null, generation = 0;
  function save(value, filename) {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = doc.createElement('a');
    link.href = url; link.download = filename; doc.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function date(value) {
    if (!value || !Number.isFinite(Date.parse(value))) return 'Kayıt tarihi belirtilmemiş';
    return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(value));
  }
  async function load() {
    const token = ++generation; found = null;
    byId('cloudPlanStatus').textContent = 'Ortak kayıt okunuyor…';
    byId('cloudPlanRecord').hidden = true; byId('cloudPlanErrorBox').hidden = true;
    byId('cloudPlanDownload').disabled = true; byId('cloudPlanDownloadAll').disabled = true; byId('cloudPlanRetry').disabled = true;
    let timer;
    try {
      const result = await Promise.race([readCloud(g.fetch?.bind(g), g.SOMASS_CLOUD_CONFIG),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Bağlantı zaman aşımına uğradı. İnternet bağlantısını kontrol edip yeniden dene.')), 12000); })]);
      if (token !== generation) return;
      found = result;
      byId('cloudPlanName').textContent = found.active.name;
      byId('cloudPlanCounts').textContent = found.active.plan.objects.length + ' öğe · ' + found.active.plan.walls.length + ' duvar · ' + found.bundle.versions.length + ' tasarım sürümü';
      byId('cloudPlanDate').textContent = 'Son ortak kayıt: ' + date(found.row.updated_at || found.active.updatedAt);
      byId('cloudPlanRecord').hidden = false; byId('cloudPlanStatus').textContent = 'Son kayıtlı planın bulundu.';
      byId('cloudPlanDownload').disabled = false; byId('cloudPlanDownloadAll').disabled = false;
    } catch (error) {
      if (token !== generation) return;
      byId('cloudPlanStatus').textContent = 'Bulut bağlantısı tamamlanamadı. Yeniden deneyebilirsin.';
      byId('cloudPlanError').textContent = String(error.message || error); byId('cloudPlanErrorBox').hidden = false;
    } finally {
      clearTimeout(timer); if (token === generation) byId('cloudPlanRetry').disabled = false;
    }
  }
  function backupLocal() {
    const status = byId('cloudPlanLocalStatus');
    try {
      const recovery = g.SOMASS_PLAN_RECOVERY, base = g.SOMASS_STATIC_SITE?.storageKey;
      if (!recovery || typeof recovery.inspect !== 'function') throw Error('Yerel yedekleme aracı yüklenemedi.');
      const bundle = recovery.inspect(g.localStorage, base, () => {});
      if (!bundle.records.length) { status.textContent = 'Bu tarayıcıda önceki plan kaydı bulunamadı.'; return; }
      const rawOnly = { format: bundle.format, storageKey: bundle.storageKey, exportedAt: new Date().toISOString(),
        records: bundle.records.map(record => ({ key: record.key, kind: record.kind, raw: record.raw })) };
      save(rawOnly, 'somass-bu-bilgisayar-kayitlari.json');
      status.textContent = 'Bu bilgisayardaki kayıtların ayrı yedeği indirildi.';
    } catch (_) { status.textContent = 'Bu tarayıcıdaki kayıtlara erişilemedi. Buluttaki planını yine de indirebilirsin.'; }
  }
  function mount() {
    byId('cloudPlanBackupLocal').onclick = backupLocal;
    byId('cloudPlanRetry').onclick = load;
    byId('cloudPlanDownload').onclick = () => { if (found) save(found.active.plan, 'somass-son-plan.json'); };
    byId('cloudPlanDownloadAll').onclick = () => { if (found) save(found.bundle, 'somass-bulut-surumleri.json'); };
    load();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount, { once: true }); else mount();
})(typeof globalThis !== 'undefined' ? globalThis : this);
