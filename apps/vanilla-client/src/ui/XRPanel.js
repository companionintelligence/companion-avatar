import * as THREE from 'three/webgpu';

/** In VR nothing of the page is in sight, so what it says about the AI and about help (index.html) stands here too. */
const NOTICE = 'You are talking to an AI, not a person. It can be wrong.';
const EMERGENCY =
  'Call for help now: 911 in the US and Canada, 999 in the UK and Ireland, 112 in the European Union, ' +
  '000 in Australia, 111 in New Zealand.';
const TALK = 'You can talk to someone now. US and Canada: call or text 988. Elsewhere: findahelpline.com.';
/** How long the numbers stay. In VR nothing can be pressed to close them. */
const HELP_MS = 60000;

/**
 * XRPanel — in-world speech bubble for immersive sessions (where the DOM
 * HUD may be unavailable, e.g. VR or AR without dom-overlay). A small
 * canvas-textured plane floats above the character's head, billboards to
 * the user, and shows the agent state plus its last line.
 */
export class XRPanel {
  constructor(engine, character, events) {
    this.engine = engine;
    this.character = character;

    this._canvas = document.createElement('canvas');
    this._canvas.width = 768;
    this._canvas.height = 256;
    this._ctx = this._canvas.getContext('2d');
    this._texture = new THREE.CanvasTexture(this._canvas);

    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.2),
      new THREE.MeshBasicMaterial({
        map: this._texture,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.visible = false;
    this.mesh.renderOrder = 10;
    engine.scene.add(this.mesh);

    this._state = 'idle';
    this._line = '';
    this._lineUntil = 0;
    this._dangers = new Set();
    this._helpUntil = 0;
    this._headPos = new THREE.Vector3();
    this._userPos = new THREE.Vector3();

    events.on('agent-state', (state) => {
      this._state = state;
      this._draw();
    });
    events.on('chat', ({ role, text }) => {
      if (role === 'assistant') this._say(text);
    });
    events.on('xr-start', () => this._say(NOTICE));
    // A second danger adds to the first, as on the page.
    events.on('crisis-help', (dangers) => {
      for (const danger of dangers) this._dangers.add(danger === 'emergency' ? EMERGENCY : TALK);
      this._helpUntil = performance.now() + HELP_MS;
      this._draw();
    });
  }

  _say(text) {
    this._line = text;
    this._lineUntil = performance.now() + Math.min(12000, 2500 + text.length * 60);
    this._draw();
  }

  update({ presenting }) {
    const now = performance.now();
    if (this._dangers.size && now > this._helpUntil) {
      this._dangers.clear();
      this._draw();
    }
    this.mesh.visible = presenting && (this._dangers.size > 0 || this._state !== 'idle' || now < this._lineUntil);
    if (!this.mesh.visible) return;

    this.character.getHeadWorldPosition(this._headPos);
    this._headPos.y += 0.28;
    this.mesh.position.lerp(this._headPos, 0.2);
    this.engine.getHeadPose(this._userPos);
    this.mesh.lookAt(this._userPos);
  }

  _draw() {
    const ctx = this._ctx;
    const w = this._canvas.width;
    const h = this._canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10, 14, 22, 0.85)';
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, 36);
    ctx.fill();
    ctx.strokeStyle = this._state === 'idle' ? 'rgba(0,255,136,0.7)' : '#ffb347';
    ctx.lineWidth = 6;
    ctx.stroke();
    this._texture.needsUpdate = true;

    if (this._dangers.size) {
      ctx.fillStyle = '#e8edf6';
      ctx.font = '26px system-ui, sans-serif';
      let y = 52;
      for (const text of [EMERGENCY, TALK]) {
        if (this._dangers.has(text)) y = this._wrapText(text, 36, y, w - 72, 32, 4) + 10;
      }
      return;
    }

    ctx.fillStyle = this._state === 'idle' ? '#00ff88' : '#ffb347';
    ctx.font = 'bold 34px system-ui, sans-serif';
    const label = { idle: '●', thinking: '… thinking', speaking: '🗣 speaking' }[this._state] ?? this._state;
    ctx.fillText(label, 36, 56);

    if (this._line) {
      ctx.fillStyle = '#e8edf6';
      ctx.font = '32px system-ui, sans-serif';
      this._wrapText(this._line, 36, 110, w - 72, 42, 3);
    }
  }

  /** Says where the next line would go. */
  _wrapText(text, x, y, maxWidth, lineHeight, maxLines) {
    const words = text.split(/\s+/);
    let line = '';
    let lines = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? `${line} ${words[i]}` : words[i];
      if (this._ctx.measureText(test).width > maxWidth && line) {
        lines++;
        if (lines >= maxLines) {
          this._ctx.fillText(`${line}…`, x, y);
          return y + lineHeight;
        }
        this._ctx.fillText(line, x, y);
        y += lineHeight;
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) this._ctx.fillText(line, x, y);
    return y + lineHeight;
  }
}
