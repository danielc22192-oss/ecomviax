// Camión articulado modelado con formas simples (sin descargar modelos ni imágenes). Se orienta hacia +z.
import * as THREE from "three";

const M = (c, m = 0.5, r = 0.45, e) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, ...(e ? { emissive: e, emissiveIntensity: 1.6 } : {}) });
const caja = (w, h, d, mat, x, y, z, padre) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); padre.add(m); return m; };

const LOGOS = { COORDINADORA: "coordinadora", INTERRAPIDISIMO: "interrapidisimo", ENVIA: "envia" };
const cacheLogo = {};
/** Rótulo del costado: panel claro con el logo oficial (si lo tenemos) y el nombre de la transportadora. */
function rotulo(nombre) {
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 256; const x = cv.getContext("2d");
  x.fillStyle = "#f4f6fb"; x.beginPath(); x.roundRect(0, 0, 512, 256, 28); x.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const pinta = (img) => {
    x.fillStyle = "#f4f6fb"; x.fillRect(0, 0, 512, 256);
    if (img) x.drawImage(img, 28, 58, 140, 140);
    x.fillStyle = "#141a2a"; x.font = "700 56px system-ui, sans-serif"; x.textBaseline = "middle";
    const t = nombre.charAt(0) + nombre.slice(1).toLowerCase();
    x.fillText(t, img ? 188 : 28, 128, img ? 300 : 460); tex.needsUpdate = true;
  };
  pinta(null);
  const f = LOGOS[String(nombre).toUpperCase()];
  if (f) {
    if (cacheLogo[f]) pinta(cacheLogo[f]);
    else { const im = new Image(); im.onload = () => { cacheLogo[f] = im; pinta(im); }; im.src = `/transportadoras/${f}.png`; }
  }
  return tex;
}

export function crearCamion({ contenedor = 0x3560d8, alerta = 0xff4d5e, cabina = 0xe9edf5, transportadora = null } = {}) {
  const g = new THREE.Group(), luces = [];
  const oscuro = M(0x0b0d12, 0.7, 0.4), acero = M(0x7d8596, 0.9, 0.3), pintura = M(cabina, 0.55, 0.28), vidrio = M(0x0a1220, 0.9, 0.08), cm = M(contenedor, 0.35, 0.42);
  const costilla = M(contenedor, 0.6, 0.3), azulOscuro = M(0x0d1b44, 0.7, 0.3);
  caja(2.1, 0.32, 10.8, oscuro, 0, 0.95, 0, g);
  const L = 7.8, zc = -1.55, yc = 0.95 + 0.16 + 1.5;
  caja(2.62, 3, L, cm, 0, yc, zc, g);
  for (let i = 0; i <= 26; i++) { const z = zc - L / 2 + 0.15 + (i * (L - 0.3)) / 26; [-1, 1].forEach((s) => caja(0.07, 2.85, 0.13, costilla, s * 1.33, yc, z, g)); }
  caja(2.7, 0.12, L + 0.06, azulOscuro, 0, yc + 1.52, zc, g);
  caja(2.7, 0.1, L + 0.06, azulOscuro, 0, yc - 1.52, zc, g);
  [-1, 1].forEach((s) => caja(0.04, 0.36, L * 0.55, M(0x3d5fc4, 0.2, 0.3, 0x2f55c8), s * 1.355, yc + 0.2, zc + 0.4, g));
  if (transportadora) {
    const tex = rotulo(transportadora);
    [-1, 1].forEach((sg) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true })); p.position.set(sg * 1.37, yc, zc + 0.2); p.rotation.y = sg * Math.PI / 2; g.add(p); });
  }
  caja(2.62, 3, 0.12, azulOscuro, 0, yc, zc - L / 2, g);
  caja(0.06, 2.8, 0.06, acero, 0, yc, zc - L / 2 - 0.07, g);
  const cz = 4.35, base = 0.95 + 0.16;
  caja(2.45, 2.1, 2.5, pintura, 0, base + 1.05, cz, g);
  caja(2.45, 1.0, 1.5, pintura, 0, base + 2.6, cz - 0.5, g);
  const deflector = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.9, 1.9), pintura); deflector.position.set(0, base + 3.25, cz - 0.8); deflector.rotation.x = 0.38; g.add(deflector);
  caja(2.4, 1.0, 0.06, vidrio, 0, base + 1.9, cz + 1.27, g);
  [-1, 1].forEach((s) => caja(0.06, 0.9, 1.3, vidrio, s * 1.24, base + 1.75, cz + 0.35, g));
  caja(2.45, 0.75, 0.12, M(0x14161d, 0.8, 0.35), 0, base + 0.62, cz + 1.27, g);
  for (let i = 0; i < 5; i++) caja(2.0, 0.04, 0.05, acero, 0, base + 0.4 + i * 0.12, cz + 1.34, g);
  caja(2.65, 0.4, 0.35, M(0x15171d, 0.8, 0.3), 0, 0.95 + 0.1, cz + 1.38, g);
  [-1, 1].forEach((s) => {
    caja(0.5, 0.22, 0.1, M(0xffffff, 0, 0.2, 0xdfe8ff), s * 0.88, base + 1.1, cz + 1.3, g);
    luces.push(caja(0.34, 0.16, 0.08, M(alerta, 0, 0.3, alerta), s * 1.0, yc - 1.2, zc - L / 2 - 0.1, g));
    caja(0.1, 1.2, 0.1, acero, s * 1.12, base + 2.2, cz + 0.1, g);
  });
  const llanta = new THREE.CylinderGeometry(0.58, 0.58, 0.42, 28), aro = new THREE.CylinderGeometry(0.33, 0.33, 0.44, 20), mLlanta = M(0x0a0a0c, 0.1, 0.9);
  const rueda = (x, z) => { const w = new THREE.Group(); const t = new THREE.Mesh(llanta, mLlanta); t.rotation.z = Math.PI / 2; w.add(t); const r = new THREE.Mesh(aro, acero); r.rotation.z = Math.PI / 2; w.add(r); w.position.set(x, 0.58, z); g.add(w); };
  [-1, 1].forEach((s) => { [4.6, 3.3, -4.6, -3.4, -2.2].forEach((z) => rueda(s * 1.05, z)); });
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 12.5), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }));
  sombra.rotation.x = -Math.PI / 2; sombra.position.y = 0.02; g.add(sombra);
  g.userData.luces = luces;
  return g;
}
