// Seguimiento 3D: intro de carretera con camiones en movimiento que "salta" a un mapa de Colombia en relieve donde cada camión
// detenido es un pedido que necesita intervención. Three.js se carga aparte; sin WebGL el componente muestra la lista.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { DEPARTAMENTOS } from "../colombia";
import { crearCamion } from "./camion.js";

const ROJO = 0xff4d5e, AMBAR = 0xf2b45a, ESCALA = 0.03, OX = 364, OY = 500;
const suave = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const rebote = (t) => { t = Math.min(1, Math.max(0, t)); const c = 1.70158 + 1; return 1 + c * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); };

function poligonos(d) {
  return d.split("M").filter(Boolean).map((sub) => [...sub.matchAll(/(\d+) (\d+)/g)].map((m) => new THREE.Vector2((+m[1] - OX) * ESCALA, -(+m[2] - OY) * ESCALA))).filter((p) => p.length > 2);
}

/** camiones: [{ ciudad, etiqueta, critico, xy: [x, y] | null }]. Solo los que tienen xy se ponen en el mapa. */
export function iniciarSeguimiento(canvas, contenedor, { camiones, intro, alElegir, alMapa, alRendirse }) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); } catch { alRendirse(); return null; }
  const movil = matchMedia("(max-width: 800px)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, movil ? 1.75 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const escena = new THREE.Scene(); escena.background = new THREE.Color(0x070a16); escena.fog = new THREE.Fog(0x0a1030, 60, 170);
  escena.add(new THREE.HemisphereLight(0x8fa8ff, 0x0a0a12, 1.2));
  const sol = new THREE.DirectionalLight(0xdfe8ff, 4.2); sol.position.set(-20, 30, 15); escena.add(sol);
  const borde = new THREE.DirectionalLight(0x5f8cff, 2.0); borde.position.set(25, 10, -25); escena.add(borde);
  const foco = new THREE.PointLight(0x7f9cff, 260, 120); foco.position.set(0, 26, -40); escena.add(foco);
  const cam = new THREE.PerspectiveCamera(movil ? 48 : 36, 1, 0.1, 400);
  const mat = (c, m, r) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r });

  // ---------- Carretera (intro) ----------
  const via = new THREE.Group(); escena.add(via);
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(120, 260), mat(0x10131c, 0.5, 0.55)); suelo.rotation.x = -Math.PI / 2; suelo.position.z = -60; via.add(suelo);
  const linea = (x) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 260), new THREE.MeshStandardMaterial({ color: 0, emissive: 0x5f8cff, emissiveIntensity: 2.4 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, -60); via.add(m); };
  linea(-11.5); linea(11.5);
  const rayas = [];
  const geoRaya = new THREE.PlaneGeometry(0.22, 3.2), matRaya = new THREE.MeshStandardMaterial({ color: 0, emissive: 0x9dbaff, emissiveIntensity: 1.5 });
  for (let z = 60; z > -200; z -= 7) for (const x of [-5.5, 0, 5.5]) { const m = new THREE.Mesh(geoRaya, matRaya); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); via.add(m); rayas.push(m); }
  const puestos = [[-5.5, -4], [5.5, -30], [-5.5, -52], [5.5, -76], [-5.5, -102]];
  const nVia = Math.min(5, Math.max(3, camiones.length));
  const camionesVia = Array.from({ length: nVia }, (_, i) => {
    const c = camiones[i % Math.max(1, camiones.length)];
    const t = crearCamion({ transportadora: c && c.transportadora, alerta: c && !c.critico ? AMBAR : ROJO, contenedor: [0x3560d8, 0x2c58c8, 0x4a72e0, 0x2f55c8, 0x3b66d6][i] });
    t.scale.setScalar(1.4); t.rotation.y = Math.PI + (i % 2 ? 0.015 : -0.015); via.add(t); return { t, x: puestos[i][0], z: puestos[i][1] };
  });

  // ---------- Mapa ----------
  const mapa = new THREE.Group(); const relieve = new THREE.Group(); mapa.add(relieve);
  const matBorde = new THREE.LineBasicMaterial({ color: 0x7f9cff, transparent: true, opacity: 0.9 });
  const matRelieve = new THREE.MeshStandardMaterial({ color: 0x101a3d, metalness: 0.6, roughness: 0.35, emissive: 0x0a1230, emissiveIntensity: 0.8 });
  DEPARTAMENTOS.forEach((d) => poligonos(d).forEach((pts) => {
    relieve.add(new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.35, bevelEnabled: false }), matRelieve));
    relieve.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, p.y, 0.36))), matBorde));
  }));
  relieve.rotation.x = -Math.PI / 2.7; escena.add(mapa); mapa.visible = false;
  const rejilla = new THREE.GridHelper(120, 120, 0x1a2450, 0x10163a); rejilla.position.y = -6; mapa.add(rejilla);
  const enMapa = [];
  const usadas = {};
  camiones.forEach((c, i) => {
    if (!c.xy) return;
    const k = c.xy.join(","); const n = (usadas[k] = (usadas[k] || 0) + 1) - 1;
    const col = c.critico ? ROJO : AMBAR;
    const t = crearCamion({ alerta: col, transportadora: c.transportadora }); t.scale.setScalar(0.2);
    const p = new THREE.Vector3((c.xy[0] - OX) * ESCALA + n * 1.6, -(c.xy[1] - OY) * ESCALA + n * 0.8, 0.4).applyEuler(relieve.rotation);
    t.position.copy(p); t.rotation.y = Math.PI * 0.8 + i * 0.7; mapa.add(t);
    const haz = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 8), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5 })); haz.position.copy(p).add(new THREE.Vector3(0, 1.6, 0)); mapa.add(haz);
    const anillo = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, side: THREE.DoubleSide })); anillo.rotation.x = -Math.PI / 2; anillo.position.copy(p).add(new THREE.Vector3(0, 0.03, 0)); mapa.add(anillo);
    enMapa.push({ i, t, haz, anillo, p, col });
  });

  // ---------- Etiquetas (HTML) ----------
  const etiquetas = enMapa.map(({ i, col }) => {
    const c = camiones[i]; const e = document.createElement("button"); e.type = "button"; e.className = "sg-etiqueta"; e.style.setProperty("--c", col === ROJO ? "#ff6b78" : "#f2b45a");
    e.innerHTML = `<b></b><span></span>`; e.firstChild.textContent = c.etiqueta; e.lastChild.textContent = c.ciudad; e.setAttribute("aria-label", `${c.ciudad}, detenido ${c.etiqueta}. Abrir detalle`);
    e.addEventListener("click", () => alElegir(i)); e.style.opacity = "0"; e.style.pointerEvents = "none"; contenedor.appendChild(e); return e;
  });
  const flash = document.createElement("div"); flash.className = "sg-flash"; contenedor.appendChild(flash);

  // ---------- Composición ----------
  const comp = new EffectComposer(renderer); comp.addPass(new RenderPass(escena, cam));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.7, 0.62); comp.addPass(bloom);
  let ancho = 1, alto = 1, finalMapa = new THREE.Vector3(), objetivoMapa = new THREE.Vector3(0.5, 0, -2);
  const medir = () => {
    ancho = Math.max(1, contenedor.clientWidth); alto = Math.max(1, contenedor.clientHeight);
    renderer.setSize(ancho, alto, false); comp.setSize(ancho, alto); cam.aspect = ancho / alto; cam.updateProjectionMatrix();
    const f = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), d = Math.max(29 / (2 * f), 27 / (2 * f * cam.aspect)) * 1.0;
    finalMapa.set(0, 0.857 * d, 0.515 * d).add(new THREE.Vector3(0, 0, -1));
  };
  medir();
  const ro = new ResizeObserver(medir); ro.observe(contenedor);

  // ---------- Línea de tiempo ----------
  const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches || localStorage.getItem("ecomvia-movimiento") === "no";
  const T_VIA = 2.7, T_CAMBIO = 3.05, T_FIN = 4.5;
  let t0 = performance.now(), fase = intro && !reducido ? "intro" : "mapa", elegido = -1, pausado = false, muerto = false, id = 0, ultimo = performance.now(), visible = true;
  const tmp = new THREE.Vector3(), altoInicio = new THREE.Vector3(0, 95, 60);
  const mostrarMapa = () => { via.visible = false; mapa.visible = true; escena.fog.near = 80; escena.fog.far = 260; };
  if (fase === "mapa") { mostrarMapa(); cam.position.copy(finalMapa); cam.lookAt(objetivoMapa); enMapa.forEach((m) => m.t.scale.setScalar(0.2)); }
  else { cam.position.set(movil ? -6 : -11, movil ? 9 : 6, movil ? 30 : 28); cam.lookAt(movil ? 0 : 2, 2.6, -48); }
  const aMapa = () => { if (fase !== "mapa") { fase = "mapa"; mostrarMapa(); flash.style.opacity = "0"; cam.position.copy(finalMapa); cam.lookAt(objetivoMapa); enMapa.forEach((m) => m.t.scale.setScalar(0.2)); alMapa(); } };
  if (fase === "mapa") queueMicrotask(alMapa);

  function cuadro(ahora) {
    id = requestAnimationFrame(cuadro);
    if (pausado || muerto || !visible || document.hidden) { ultimo = ahora; return; }
    const dt = Math.min(0.05, (ahora - ultimo) / 1000); ultimo = ahora; const t = (ahora - t0) / 1000;
    if (fase === "intro") {
      const p = Math.min(1, t / T_VIA), vel = Math.pow(1 - p, 2);
      camionesVia.forEach(({ t: c, x, z }, i) => { const q = suave(Math.max(0, (t - i * 0.12) / (T_VIA - i * 0.12))); c.position.set(x, 0, z + 60 * (1 - q)); c.userData.luces.forEach((l) => { l.material.emissiveIntensity = q > 0.6 ? 0.6 + (0.5 + 0.5 * Math.sin(t * 7 + i)) * 2.4 : 0.4; }); });
      rayas.forEach((r) => { r.position.z += vel * 60 * dt; if (r.position.z > 60) r.position.z -= 260; });
      if (t > T_VIA) flash.style.opacity = String(Math.min(1, (t - T_VIA) / (T_CAMBIO - T_VIA)));
      if (t >= T_CAMBIO) {
        fase = "giro"; mostrarMapa(); t0 = ahora; cam.position.copy(altoInicio); cam.lookAt(objetivoMapa); enMapa.forEach((m) => m.t.scale.setScalar(0.001));
      }
    } else if (fase === "giro") {
      const k = t / (T_FIN - T_CAMBIO);
      flash.style.opacity = String(Math.max(0, 1 - t / 0.55));
      tmp.lerpVectors(altoInicio, finalMapa, suave(k)); cam.position.copy(tmp); cam.lookAt(objetivoMapa);
      enMapa.forEach((m, j) => m.t.scale.setScalar(0.2 * Math.max(0.001, rebote((k - 0.25 - j * 0.07) / 0.35))));
      if (k >= 1) { fase = "mapa"; alMapa(); }
    } else {
      enMapa.forEach(({ t: c, anillo }, j) => {
        if (!reducido) { const u = (t * 0.6 + j * 0.3) % 1; anillo.scale.setScalar(1 + u * 1.6); anillo.material.opacity = 0.8 * (1 - u); c.userData.luces.forEach((l) => { l.material.emissiveIntensity = 0.6 + (0.5 + 0.5 * Math.sin(t * 3 + j)) * 2.4; }); }
      });
    }
    if (fase === "mapa" || fase === "giro") {
      enMapa.forEach(({ t: c, p }, j) => {
        tmp.copy(p).add(new THREE.Vector3(0, 3.4, 0)).project(cam);
        const e = etiquetas[j]; e.style.left = `${(tmp.x * 0.5 + 0.5) * ancho}px`; e.style.top = `${(-tmp.y * 0.5 + 0.5) * alto}px`;
        const listo = fase === "mapa"; e.style.opacity = listo ? "1" : "0"; e.style.pointerEvents = listo ? "auto" : "none";
        e.classList.toggle("sg-elegida", enMapa[j].i === elegido);
      });
    }
    comp.render();
  }
  id = requestAnimationFrame(cuadro);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(contenedor);

  return {
    elegir(i) { elegido = i; },
    saltar: aMapa,
    pausar(si) { pausado = si; },
    parar() {
      muerto = true; cancelAnimationFrame(id); ro.disconnect(); io.disconnect();
      etiquetas.forEach((e) => e.remove()); flash.remove();
      escena.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
      comp.dispose(); renderer.dispose();
    },
  };
}
