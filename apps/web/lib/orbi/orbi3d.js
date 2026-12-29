// Orbi en 3D (Three.js): cerámica blanca, vidrio negro con ojos LED, metal y goma, iluminado con un estudio de luces propio.
// Todo se modela aquí con geometría; no descarga modelos ni imágenes. Hay un solo lienzo, que se muda de la portada al mapa.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Sprite, SpriteMaterial, PMREMGenerator, CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping, PCFShadowMap, AdditiveBlending, DoubleSide, BackSide,
  BufferGeometry, BufferAttribute, SphereGeometry, CapsuleGeometry, CylinderGeometry, TorusGeometry, LatheGeometry, PlaneGeometry, BoxGeometry, TubeGeometry, CatmullRomCurve3, CircleGeometry, Vector2, Vector3,
  MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, DirectionalLight, PointLight, Color, RepeatWrapping,
} from "three";

const N = 2.7, A = 1.3, B = 1.06, C = 1.08;               // casco: superelipsoide
const pot = (v) => Math.pow(Math.abs(v), N);
const frente = (x, y) => C * Math.pow(Math.max(0, 1 - pot(x / A) - pot(y / B)), 1 / N);
/** Borde del visor: rectángulo muy redondeado. */
const borde = (t, k = 1) => { const c = Math.cos(t), s = Math.sin(t), e = 2 / 3.4; return [Math.sign(c) * Math.pow(Math.abs(c), e) * 0.98 * k, Math.sign(s) * Math.pow(Math.abs(s), e) * 0.66 * k - 0.02]; };

function casco() {
  const g = new SphereGeometry(1, 128, 96), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.pow(pot(x) + pot(y) + pot(z), -1 / N);
    p.setXYZ(i, x * r * A, y * r * B, z * r * C);
  }
  g.computeVertexNormals(); return g;
}
function visor() {
  const R = 28, S = 128, pos = [], uv = [], idx = [];
  for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
    const k = i / R, [x, y] = borde((j / S) * Math.PI * 2, k);
    pos.push(x, y, frente(x, y) + 0.012 + 0.07 * (1 - k * k)); uv.push(x / 1.96 + 0.5, (y + 0.02) / 1.32 + 0.5);
    if (i < R && j < S) { const a = i * (S + 1) + j, b = a + S + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Tubo que sigue la superficie del casco. */
const sobreCasco = (k, grueso, sube = 0.012) => new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 96 }, (_, i) => { const [x, y] = borde((i / 96) * Math.PI * 2, k); return new Vector3(x, y, frente(x, y) + sube); }), true), 240, grueso, 14, true);

function lienzo(w, h, pinta) { const c = document.createElement("canvas"); c.width = w; c.height = h; pinta(c.getContext("2d"), w, h); return c; }
const textura = (c) => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; };
const halo = (color) => textura(lienzo(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, color + "cc"); g.addColorStop(0.35, color + "40"); g.addColorStop(1, color + "00"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }));

/** Estudio: cuarto oscuro con cajas de luz; es lo que se refleja en el casco y el vidrio. */
function estudio(renderer) {
  const s = new Scene(), luz = (w, h, x, y, z, color, f) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(f), side: DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new Mesh(new BoxGeometry(30, 30, 30), new MeshBasicMaterial({ color: 0x07090f, side: BackSide })));
  luz(7, 4.5, -6, 7, 7, 0xffffff, 9); luz(1.6, 9, 9, 2, 4, 0x9dbaff, 9); luz(1.4, 9, -10, 0, -2, 0xb9ccff, 8); luz(9, 2, 2, 10, -4, 0xffffff, 6); luz(12, 3, 0, -9, 4, 0x2f55c8, 1.6); luz(2.2, 2.2, 4, 4, 10, 0xfff1e0, 3);
  const g = new PMREMGenerator(renderer), t = g.fromScene(s, 0.015).texture; g.dispose(); return t;
}

export function crearOrbi(alPerder) {
  const canvas = document.createElement("canvas"); canvas.className = "orbi-lienzo"; canvas.setAttribute("aria-hidden", "true");
  let renderer;
  try { renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" }); } catch { return null; }
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const escena = new Scene(), camara = new PerspectiveCamera(24, 200 / 230, 0.1, 50);
  camara.position.set(0.06, 0.4, 13.9); camara.lookAt(0.06, -0.33, 0);
  escena.environment = estudio(renderer);

  // Materiales. La rugosidad lleva un grano fino para que la cerámica no parezca plástico perfecto.
  const grano = new CanvasTexture(lienzo(256, 256, (x, w, h) => { const d = x.createImageData(w, h); for (let i = 0; i < d.data.length; i += 4) { const v = 205 + Math.random() * 50; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); }));
  grano.wrapS = grano.wrapT = RepeatWrapping; grano.repeat.set(3, 3);
  const ceramica = new MeshPhysicalMaterial({ color: 0xc6ccd8, roughness: 0.44, roughnessMap: grano, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.14, envMapIntensity: 0.8 });
  const metal = new MeshStandardMaterial({ color: 0x8b93a5, roughness: 0.3, roughnessMap: grano, metalness: 1 });
  const grafito = new MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.42, metalness: 0.85 });
  const goma = new MeshStandardMaterial({ color: 0x0d0f14, roughness: 0.72, metalness: 0.1 });
  const luzAzul = new MeshStandardMaterial({ color: 0x0a1430, emissive: 0x3f6dff, emissiveIntensity: 1.7, roughness: 0.4 });
  const luzFaro = new MeshStandardMaterial({ color: 0x300408, emissive: 0xff1428, emissiveIntensity: 3, roughness: 0.3 });

  const orbi = new Group(), cabeza = new Group(), cuerpo = new Group(); escena.add(orbi); orbi.add(cuerpo, cabeza);
  const pieza = (padre, geo, mat, x = 0, y = 0, z = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; padre.add(m); return m; };
  const brillo = (padre, color, t, x, y, z) => { const s = new Sprite(new SpriteMaterial({ map: halo(color), blending: AdditiveBlending, depthWrite: false, transparent: true })); s.scale.setScalar(t); s.position.set(x, y, z); padre.add(s); return s; };

  // Cabeza
  cabeza.position.y = 0.62;
  pieza(cabeza, casco(), ceramica);
  pieza(cabeza, sobreCasco(1.075, 0.018, -0.002), goma);                 // junta entre el marco y el casco
  pieza(cabeza, sobreCasco(1.02, 0.05), metal);
  const cara = lienzo(768, 512, () => {}), tCara = textura(cara);
  const vidrio = new MeshPhysicalMaterial({ color: 0x020308, roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0xffffff, emissiveMap: tCara, emissiveIntensity: 1.25, envMapIntensity: 0.75 });
  pieza(cabeza, visor(), vidrio);
  for (const l of [-1, 1]) {                                              // audífonos
    const g = new Group(); g.position.set(l * 1.27, -0.02, 0); g.rotation.z = (-l * Math.PI) / 2; cabeza.add(g);
    pieza(g, new CylinderGeometry(0.4, 0.45, 0.16, 64), grafito); pieza(g, new CylinderGeometry(0.31, 0.37, 0.16, 64), ceramica, 0, 0.12); pieza(g, new CylinderGeometry(0.13, 0.13, 0.05, 40), grafito, 0, 0.2);
    pieza(g, new TorusGeometry(0.235, 0.02, 14, 64), luzAzul, 0, 0.2).rotation.x = Math.PI / 2;
  }
  const costura = new CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => { const t = 0.32 + (i / 59) * (Math.PI - 0.64), y = Math.sin(t), z = -Math.cos(t), r = Math.pow(pot(y) + pot(z), -1 / N); return new Vector3(0, y * r * B, z * r * C * 0.999); }));
  pieza(cabeza, new TubeGeometry(costura, 100, 0.009, 8), goma);
  pieza(cabeza, new CylinderGeometry(0.13, 0.17, 0.09, 40), grafito, 0, 1.08); pieza(cabeza, new CylinderGeometry(0.028, 0.036, 0.36, 20), metal, 0, 1.27); pieza(cabeza, new SphereGeometry(0.085, 32, 24), luzFaro, 0, 1.49);
  const haloFaro = brillo(cabeza, "#ff5d6c", 0.75, 0, 1.49, 0.05);

  // Cuello y torso
  for (let i = 0; i < 4; i++) pieza(cuerpo, new TorusGeometry(0.36 - i * 0.012, 0.055, 14, 48), goma, 0, -0.42 - i * 0.075).rotation.x = Math.PI / 2;
  const perfil = new CatmullRomCurve3([[0.3, 0.02], [0.5, 0], [0.68, -0.09], [0.77, -0.28], [0.76, -0.55], [0.66, -0.88], [0.5, -1.12], [0.36, -1.22]].map(([x, y]) => new Vector3(x, y, 0))).getPoints(60).map((v) => new Vector2(v.x, v.y)).reverse();
  const torso = new Group(); torso.position.y = -0.68; torso.scale.z = 0.84; cuerpo.add(torso);
  pieza(torso, new LatheGeometry(perfil, 96), ceramica);
  pieza(torso, new TorusGeometry(0.665, 0.012, 10, 96), goma, 0, -0.88).rotation.x = Math.PI / 2;
  pieza(torso, new TorusGeometry(0.42, 0.05, 14, 64), grafito, 0, 0.02).rotation.x = Math.PI / 2;
  const pecho = new Group(); pecho.position.set(0, -0.98 - 0.02, 0.615); pecho.rotation.x = -0.02; cuerpo.add(pecho);
  pieza(pecho, new CylinderGeometry(0.255, 0.275, 0.1, 64), grafito).rotation.x = Math.PI / 2; pieza(pecho, new TorusGeometry(0.235, 0.03, 16, 64), metal, 0, 0, 0.05);
  pieza(pecho, new CircleGeometry(0.21, 48), new MeshStandardMaterial({ color: 0, roughness: 0.25, emissive: 0xffffff, emissiveIntensity: 1.8, emissiveMap: textura(lienzo(256, 256, (x) => {
    const g = x.createRadialGradient(128, 128, 4, 128, 128, 126); g.addColorStop(0, "#f2f6ff"); g.addColorStop(0.22, "#9dbaff"); g.addColorStop(0.5, "#2f55c8"); g.addColorStop(1, "#050b1e"); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    x.translate(128, 128); x.fillStyle = "#050a1a"; for (let i = 0; i < 10; i++) { x.rotate(Math.PI / 5); x.fillRect(-4, 46, 8, 72); } x.strokeStyle = "#050a1a"; x.lineWidth = 7; x.beginPath(); x.arc(0, 0, 48, 0, 7); x.stroke();
  })) }), 0, 0, 0.056);
  const haloPecho = brillo(cuerpo, "#5f8cff", 0.95, 0, -1, 0.75);

  // Propulsor
  pieza(cuerpo, new CylinderGeometry(0.36, 0.3, 0.1, 64), goma, 0, -1.93); pieza(cuerpo, new CylinderGeometry(0.24, 0.35, 0.2, 64, 1, true), metal, 0, -2.06).material.side = DoubleSide;
  const tFuego = textura(lienzo(64, 256, (x) => { for (let i = 0; i < 64; i++) { const c = 1 - Math.abs(i - 31.5) / 32, g = x.createLinearGradient(0, 0, 0, 256), a = c * c; g.addColorStop(0, `rgba(225,236,255,${a})`); g.addColorStop(0.22, `rgba(120,160,255,${a * 0.75})`); g.addColorStop(1, "rgba(47,85,200,0)"); x.fillStyle = g; x.fillRect(i, 0, 1, 256); } }));
  const fuego = new Sprite(new SpriteMaterial({ map: tFuego, blending: AdditiveBlending, depthWrite: false, transparent: true })); fuego.center.set(0.5, 1); fuego.position.set(0, -2.1, 0.02); cuerpo.add(fuego);
  const luzFuego = new PointLight(0x5f8cff, 2.4, 4); luzFuego.position.set(0, -2.35, 0.5); orbi.add(luzFuego);

  // Brazos: hombro, codo, muñeca y mano con dedos articulados.
  const brazo = (l) => {
    const hombro = new Group(), codo = new Group(), mano = new Group(), dedos = [];
    hombro.position.set(l * 0.84, -0.93, 0); cuerpo.add(hombro);
    pieza(hombro, new SphereGeometry(0.2, 40, 32), grafito); pieza(hombro, new CapsuleGeometry(0.125, 0.3, 12, 32), ceramica, 0, -0.33);
    codo.position.y = -0.64; hombro.add(codo); pieza(codo, new SphereGeometry(0.125, 32, 24), grafito);
    pieza(codo, new CylinderGeometry(0.125, 0.165, 0.42, 48), ceramica, 0, -0.3); pieza(codo, new TorusGeometry(0.163, 0.02, 12, 48), luzAzul, 0, -0.49).rotation.x = Math.PI / 2; pieza(codo, new CylinderGeometry(0.15, 0.1, 0.08, 40), grafito, 0, -0.55);
    mano.position.y = -0.62; codo.add(mano);
    const palma = pieza(mano, new SphereGeometry(0.15, 32, 24), grafito, 0, -0.08); palma.scale.set(1, 1, 0.55);
    [[-0.1, 0.12], [-0.034, 0.03], [0.034, -0.03], [0.1, -0.12]].forEach(([x, giro], i) => {
      const d = new Group(), f = new Group(), largo = i === 0 || i === 3 ? 0.08 : 0.1; d.position.set(x, -0.18, 0); d.rotation.z = -giro * 1.6; mano.add(d);
      pieza(d, new CapsuleGeometry(0.032, largo, 6, 16), ceramica, 0, -0.06); f.position.y = -0.13; d.add(f); pieza(f, new SphereGeometry(0.03, 16, 12), grafito); pieza(f, new CapsuleGeometry(0.028, largo * 0.8, 6, 16), ceramica, 0, -0.06); dedos.push([d, f]);
    });
    const pulgar = new Group(); pulgar.position.set(-l * 0.13, -0.06, 0.02); pulgar.rotation.z = -l * 0.9; mano.add(pulgar); pieza(pulgar, new CapsuleGeometry(0.034, 0.1, 6, 16), ceramica, 0, -0.07);
    return { hombro, codo, mano, dedos };
  };
  const izq = brazo(-1), der = brazo(1);

  const sol = new DirectionalLight(0xffffff, 2.1); sol.position.set(-3.5, 6, 6); sol.castShadow = true; sol.shadow.mapSize.set(1024, 1024); sol.shadow.radius = 5; sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.02;
  Object.assign(sol.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3.4, near: 2, far: 16 }); escena.add(sol);
  const contra = new DirectionalLight(0x7aa0ff, 2.6); contra.position.set(4, 2.5, -4); escena.add(contra);

  // Cara: ojos LED con puntos, dibujados en la pantalla que va detrás del vidrio.
  let pintada = "";
  const pintar = (ox, oy, abre, feliz) => {
    const clave = `${ox.toFixed(1)}|${oy.toFixed(1)}|${abre.toFixed(2)}|${feliz}`; if (clave === pintada) return; pintada = clave;
    const x = cara.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.shadowBlur = 0; x.fillStyle = "#000"; x.fillRect(0, 0, 768, 512);
    const f = x.createRadialGradient(384 + ox, 260 + oy, 20, 384 + ox, 260 + oy, 330); f.addColorStop(0, "#07102b"); f.addColorStop(1, "#000"); x.fillStyle = f; x.fillRect(0, 0, 768, 512);
    for (const l of [-1, 1]) {
      const cx = 384 + l * 128 + ox, cy = 252 + oy; x.shadowColor = "#4f7dff"; x.shadowBlur = 38;
      if (feliz) { x.strokeStyle = "#b8ceff"; x.lineWidth = 30; x.lineCap = "round"; x.beginPath(); x.arc(cx, cy + 34, 50, Math.PI * 1.12, Math.PI * 1.88); x.stroke(); continue; }
      const h = Math.max(9, 122 * abre), g = x.createLinearGradient(0, cy - h / 2, 0, cy + h / 2); g.addColorStop(0, "#c9dbff"); g.addColorStop(0.5, "#82a8ff"); g.addColorStop(1, "#3d6cff"); x.fillStyle = g; x.beginPath(); x.roundRect(cx - 34, cy - h / 2, 68, h, Math.min(34, h / 2)); x.fill();
    }
    x.shadowBlur = 0; x.fillStyle = "rgba(0,0,0,.34)"; for (let i = 0; i < 768; i += 8) x.fillRect(i, 0, 2, 512); for (let i = 0; i < 512; i += 8) x.fillRect(0, i, 768, 2);
    tCara.needsUpdate = true;
  };

  // Poses: [hombro z, hombro x, codo z, codo x] de cada brazo; los ángulos crecen hacia afuera del cuerpo.
  const POSES = {
    saluda: { i: [0.3, 0.1, 0.12, -0.35], d: [1.25, 0, 1.45, 0], dedos: 0.12 },
    apunta: { i: [0.3, 0.1, 0.12, -0.35], d: [1.0, -0.3, 0.62, -0.1], dedos: 0.1 },
    feliz: { i: [1.3, 0, 1.35, 0], d: [1.3, 0, 1.35, 0], dedos: 0.12 },
  };
  let nivel = 0, cuadros = 0, lentos = 0;                    // 0 completo · 1 liviano · 2 quieto, para equipos que no alcanzan
  let caja = null, meta = [0, 0], pose = "saluda", raf = 0, antes = 0, visible = true, puntero = [0, 0];
  const v = { mx: 0, my: 0, i: [...POSES.saluda.i], d: [...POSES.saluda.d] };
  const quieto = () => document.documentElement.classList.contains("quieto") || matchMedia("(prefers-reduced-motion: reduce)").matches;

  const dibujar = (t, k) => {
    const P = POSES[pose], lerp = (a, b) => a + (b - a) * k, s = t / 1000, vivo = quieto() ? 0 : 1;
    v.mx = lerp(v.mx, Math.max(-1, Math.min(1, meta[0] + puntero[0] * 0.35 * vivo))); v.my = lerp(v.my, Math.max(-1, Math.min(1, meta[1] + puntero[1] * 0.3 * vivo)));
    for (const b of ["i", "d"]) for (let n = 0; n < 4; n++) v[b][n] = lerp(v[b][n], P[b][n]);
    const flota = Math.sin(s * 1.25) * vivo;
    orbi.position.set(0, flota * 0.07, 0); orbi.rotation.set(0.02 + v.my * 0.03, -0.16 + v.mx * 0.3, flota * 0.018);
    cabeza.rotation.set(v.my * 0.2 + Math.sin(s * 0.9) * 0.012 * vivo, v.mx * 0.4, Math.sin(s * 0.7) * 0.03 * vivo - v.mx * 0.04);
    const ola = pose !== "apunta" ? Math.sin(s * 5.2) * Math.max(0, Math.sin(s * 0.8)) * 0.26 * vivo : Math.sin(s * 1.6) * 0.03 * vivo;
    const poner = (b, q, l, o) => { b.hombro.rotation.set(q[1] + flota * 0.03, 0, l * q[0]); b.codo.rotation.set(q[3], 0, l * (q[2] + o)); };
    poner(izq, v.i, -1, pose === "feliz" ? ola : 0); poner(der, v.d, 1, ola);
    der.dedos.forEach(([d, f], n) => { const dobla = pose === "apunta" && n !== 0 ? 1.25 : P.dedos; d.rotation.x = -dobla; f.rotation.x = -dobla; });
    izq.dedos.forEach(([d, f]) => { const dobla = pose === "feliz" ? 0.12 : 0.55; d.rotation.x = -dobla; f.rotation.x = -dobla; });
    const c = (s % 4.7) / 0.17, abre = vivo && c < 2 ? Math.abs(1 - c) : 1; pintar(v.mx * 46, v.my * 34, abre, pose === "feliz");
    const pulso = 0.6 + 0.4 * Math.sin(s * 3.4) * vivo; luzFaro.emissive.set(pose === "feliz" ? 0x2dd38a : 0xff1428); luzFaro.emissiveIntensity = 0.5 + 1.3 * pulso; haloFaro.material.color.set(pose === "feliz" ? 0x5fd3a0 : 0xffffff); haloFaro.material.opacity = 0.35 + 0.6 * pulso;
    haloPecho.material.opacity = 0.5 + 0.16 * Math.sin(s * 2) * vivo; const l = 1 + (Math.sin(s * 23) * 0.06 + Math.sin(s * 37) * 0.05) * vivo; fuego.scale.set(0.62, 0.92 * l, 1); luzFuego.intensity = 2.4 * l;
    renderer.render(escena, camara);
  };
  const medir = () => { if (!caja) return; const w = caja.clientWidth, h = caja.clientHeight; if (!w || !h) return; renderer.setPixelRatio(nivel ? 1 : Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false); camara.aspect = w / h; camara.updateProjectionMatrix(); };
  // Si 30 de 40 cuadros tardan más de 90 ms, baja la calidad; si aun así no alcanza, deja a Orbi quieto.
  const vigilar = (ms) => { if (ms > 1000) return; cuadros++; if (ms > 90) lentos++; if (cuadros < 40) return; if (lentos > 30) { nivel++; renderer.shadowMap.enabled = false; escena.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); medir(); if (nivel > 1) dibujar(0, 1); } cuadros = lentos = 0; };
  const ciclo = (t) => { raf = 0; if (!caja || !visible || document.hidden || quieto() || nivel > 1) return; if (t - antes > 30) { vigilar(t - antes); const k = 1 - Math.exp(-Math.min(100, t - antes) / 170); antes = t; dibujar(t, k); } raf = requestAnimationFrame(ciclo); };
  const seguir = () => { if (!raf) raf = requestAnimationFrame(ciclo); if ((quieto() || nivel > 1) && caja) dibujar(0, 1); };
  const vista = new IntersectionObserver((es) => { visible = es.at(-1).isIntersecting; seguir(); }), tam = new ResizeObserver(() => { medir(); if (caja) dibujar(antes, 0); });
  addEventListener("pointermove", (e) => { if (!caja) return; const r = caja.getBoundingClientRect(); puntero = [Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / 700)), Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 3) / 500))]; }, { passive: true });
  document.addEventListener("visibilitychange", seguir);
  new MutationObserver(seguir).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  canvas.addEventListener("webglcontextlost", () => { caja = null; canvas.remove(); alPerder?.(); });

  return {
    montar(nueva) { if (caja) { vista.unobserve(caja); tam.unobserve(caja); } caja = nueva; caja.append(canvas); visible = true; medir(); dibujar(antes, quieto() || nivel > 1 ? 1 : 0.6); vista.observe(caja); tam.observe(caja); seguir(); },
    quitar(vieja) { if (caja !== vieja) return; vista.unobserve(vieja); tam.unobserve(vieja); caja = null; canvas.remove(); },
    estado(mira, nueva) { meta = mira; pose = nueva; seguir(); },
  };
}
