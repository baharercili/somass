(() => {
  'use strict';
  if (customElements.get('klog-viewer')) return;
  const vendor = new URL('./vendor/', document.currentScript.src);
  let library;

  function loadScript(file) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(file, vendor).href;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error(file)); };
      document.head.append(script);
    });
  }

  function dependencies() {
    if (!library) {
      library = (async () => {
        if (!window.THREE) await loadScript('three.min.js');
        await Promise.all([
          !THREE.GLTFLoader && loadScript('GLTFLoader.js'),
          !THREE.OrbitControls && loadScript('OrbitControls.js')
        ]);
        return THREE;
      })().catch(error => { library = null; throw error; });
    }
    return library;
  }

  function disposeModel(root) {
    if (!root) return;
    const resources = new Set();
    root.traverse(node => {
      if (node.geometry) resources.add(node.geometry);
      for (const material of [].concat(node.material || [])) {
        resources.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      }
    });
    resources.forEach(value => value.dispose());
  }

  class KlogViewer extends HTMLElement {
    static get observedAttributes() { return ['src', 'poster', 'alt']; }

    constructor() {
      super();
      this.attachShadow({mode: 'open'});
      this.shadowRoot.innerHTML = `<style>
        :host{display:block;position:relative;min-height:170px;aspect-ratio:4/3;isolation:isolate}
        .frame,.poster{position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box}
        .frame{overflow:hidden;background:var(--viewer-background,#f5f2ec)}
        .poster{object-fit:contain;pointer-events:none}
        canvas{position:absolute;inset:0;display:block;width:100%;height:100%;cursor:grab;touch-action:none;outline:none}
        canvas:active{cursor:grabbing}
        :focus-visible{outline:2px solid #143bb8;outline-offset:-3px}
        .controls,.message{position:absolute;font:500 12px/1.35 system-ui,sans-serif;color:#26271f;z-index:1}
        .controls{bottom:12px;right:12px;background:#f9f8f2f5;border:1px solid #77786c66;border-radius:22px;display:flex;align-items:center;overflow:hidden}
        button{border:0;color:inherit;background:transparent;cursor:pointer;min-width:42px;height:40px;padding:0 9px;font:500 19px/1 system-ui}
        button:hover{background:#dddcd4}button + button{border-left:1px solid #77786c33}
        .message{bottom:13px;left:12px;max-width:calc(100% - 24px);padding:7px 11px;border-radius:16px;background:#fcfbf4ee}
        .sr{position:absolute;width:1px;height:1px;padding:0;clip:rect(0,0,0,0);overflow:hidden;white-space:nowrap}
        [hidden]{display:none!important}
      </style>
      <div class="frame">
        <img class="poster" alt="" hidden>
        <span class="message" role="status" hidden></span>
        <span id="keys" class="sr">Döndürmek için sürükleyin veya ok tuşlarını kullanın. Artı ve eksi tuşlarıyla yakınlaştırabilir, Home tuşuyla ilk açıya dönebilirsiniz.</span>
        <div class="controls" role="group" aria-label="3D görünüm denetimleri" hidden>
          <button type="button" data-action="out" aria-label="Uzaklaştır" title="Uzaklaştır">−</button>
          <button type="button" data-action="in" aria-label="Yakınlaştır" title="Yakınlaştır">+</button>
          <button type="button" data-action="home" aria-label="İlk açıya dön" title="İlk açıya dön">↺</button>
        </div>
      </div>`;
      this.frame = this.shadowRoot.querySelector('.frame');
      this.poster = this.shadowRoot.querySelector('.poster');
      this.message = this.shadowRoot.querySelector('.message');
      this.buttons = this.shadowRoot.querySelector('.controls');
      this.buttons.addEventListener('click', e => this.act(e.target.closest('button')?.dataset.action));
      this.draw = () => { if (this.renderer && this.model) this.renderer.render(this.scene, this.camera); };
      this.generation = 0;
    }

    connectedCallback() { this.updatePoster(); this.show(); }

    disconnectedCallback() {
      this.generation++;
      this.abort?.abort();
      this.resizeObserver?.disconnect();
      this.controls?.dispose();
      disposeModel(this.model);
      this.model = null;
      if (this.renderer) {
        this.renderer.domElement.remove();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
        this.renderer = null;
      }
    }

    attributeChangedCallback(name, previous, value) {
      if (!this.isConnected || previous === value) return;
      if (name === 'src') this.show();
      else this.updatePoster();
    }

    updatePoster() {
      const url = this.getAttribute('poster');
      if (url) this.poster.src = url; else this.poster.removeAttribute('src');
      this.poster.alt = this.getAttribute('alt') || '';
      this.poster.hidden = !url || this.dataset.state === 'ready';
      this.renderer?.domElement.setAttribute('aria-label', this.getAttribute('alt') || 'Etkileşimli 3D ürün görünümü');
    }

    state(state, message = '') {
      this.dataset.state = state;
      this.setAttribute('aria-busy', String(state === 'loading'));
      this.message.textContent = message;
      this.message.hidden = !message;
      this.buttons.hidden = state !== 'ready';
      this.poster.hidden = state === 'ready' || !this.getAttribute('poster');
      if (this.renderer) this.renderer.domElement.hidden = state !== 'ready';
    }

    async show() {
      const generation = ++this.generation;
      this.abort?.abort();
      const src = this.getAttribute('src');
      if (!src) { this.state('idle'); return; }
      const abort = this.abort = new AbortController();
      this.state('loading', '3D model yükleniyor…');
      try {
        await dependencies();
        if (generation !== this.generation) return;
        this.setup();
        const url = new URL(src, document.baseURI);
        const response = await fetch(url, {signal: abort.signal});
        if (!response.ok) throw new Error('Model dosyası açılamadı.');
        const buffer = await response.arrayBuffer();
        if (generation !== this.generation) return;
        const gltf = await new Promise((resolve, reject) => {
          new THREE.GLTFLoader().parse(buffer, new URL('.', url).href, resolve, reject);
        });
        if (generation !== this.generation) { disposeModel(gltf.scene); return; }
        if (this.model) { this.scene.remove(this.model); disposeModel(this.model); }
        this.model = gltf.scene;
        this.scene.add(this.model);
        this.bounds = new THREE.Box3().setFromObject(this.model);
        if (this.bounds.isEmpty()) throw new Error('Model boş.');
        this.size = this.bounds.getSize(new THREE.Vector3()).length();
        this.state('ready');
        this.resize();
        this.dispatchEvent(new Event('load'));
      } catch (error) {
        if (generation !== this.generation) return;
        this.state('error', '3D görünüm bu cihazda açılamadı.');
        this.dispatchEvent(new CustomEvent('error', {detail: error}));
      }
    }

    setup() {
      if (this.renderer) return;
      const renderer = this.renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, powerPreference: 'low-power'});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.setClearColor(0xffffff, 0);
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
      this.scene.add(new THREE.HemisphereLight(0xfffbf5, 0x9c9c92, 1.12));
      for (const [x, y, z, strength] of [[3, 5, 4, 0.95], [-4, 2, 2, 0.32], [-1, 3, -4, 0.68]]) {
        const light = new THREE.DirectionalLight(0xffffff, strength);
        light.position.set(x, y, z);
        this.scene.add(light);
      }
      const canvas = renderer.domElement;
      canvas.tabIndex = 0;
      canvas.hidden = true;
      canvas.setAttribute('role', 'group');
      canvas.setAttribute('aria-label', this.getAttribute('alt') || 'Etkileşimli 3D ürün görünümü');
      canvas.setAttribute('aria-describedby', 'keys');
      canvas.addEventListener('keydown', e => {
        const action = {ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down', '+':'in', '=':'in', '-':'out', Home:'home'}[e.key];
        if (action) { e.preventDefault(); this.act(action); }
      });
      this.frame.insertBefore(canvas, this.poster);
      this.controls = new THREE.OrbitControls(this.camera, canvas);
      this.controls.enablePan = false;
      this.controls.addEventListener('change', this.draw);
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.frame);
    }

    resize() {
      if (!this.renderer) return;
      const width = this.frame.clientWidth, height = this.frame.clientHeight;
      if (!width || !height) return;
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      if (this.model && this.size) this.home();
    }

    home() {
      const target = this.bounds.getCenter(this.controls.target);
      const dir = new THREE.Vector3(0.7, 0.42, 1.6).normalize();
      const right = new THREE.Vector3().crossVectors(this.camera.up, dir).normalize();
      const up = new THREE.Vector3().crossVectors(dir, right);
      const tangent = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      let distance = 0;
      for (const x of [this.bounds.min.x, this.bounds.max.x]) {
        for (const y of [this.bounds.min.y, this.bounds.max.y]) {
          for (const z of [this.bounds.min.z, this.bounds.max.z]) {
            const point = new THREE.Vector3(x,y,z).sub(target);
            const fit = Math.max(Math.abs(point.dot(up)), Math.abs(point.dot(right)) / this.camera.aspect) * 1.19;
            distance = Math.max(distance, point.dot(dir) + fit / tangent);
          }
        }
      }
      this.camera.near = this.size / 4000;
      this.camera.far = Math.max(distance * 8, this.size * 20);
      this.camera.position.copy(target).addScaledVector(dir, distance);
      this.controls.minDistance = Math.min(distance * 0.65, this.size * 0.55);
      this.controls.maxDistance = distance * 3;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.draw();
    }

    act(action) {
      if (this.dataset.state !== 'ready' || !action) return;
      if (action === 'home') { this.home(); return; }
      const target = this.controls.target;
      const sphere = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(target));
      if (action === 'in' || action === 'out') {
        sphere.radius = THREE.MathUtils.clamp(sphere.radius * (action === 'in' ? 0.83 : 1.2), this.controls.minDistance, this.controls.maxDistance);
      } else {
        if (action === 'left') sphere.theta -= Math.PI / 12;
        if (action === 'right') sphere.theta += Math.PI / 12;
        if (action === 'up') sphere.phi -= Math.PI / 18;
        if (action === 'down') sphere.phi += Math.PI / 18;
        sphere.makeSafe();
      }
      this.camera.position.setFromSpherical(sphere).add(target);
      this.controls.update();
    }
  }
  customElements.define('klog-viewer', KlogViewer);
})();
