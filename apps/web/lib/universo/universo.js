// Universo de ECOMVIAX: un núcleo de datos en 3D con nodos en anillos, enlaces curvos y paquetes de luz que fluyen hacia el centro, sobre nebulosa y estrellas (Three.js).
// Lo usa _componentes/Universo.tsx, que lo carga aparte solo en el navegador. Sin datos: es pura decoración.
// La nebulosa se calcula una sola vez en una textura; después cada cuadro solo la lee. Todo lo demás son puntos y líneas muy livianos.
import { WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, Mesh, Group, Points, LineSegments, PlaneGeometry, BufferGeometry, BufferAttribute, ShaderMaterial, WebGLRenderTarget, Vector2, Vector3, MirroredRepeatWrapping, LinearFilter, AdditiveBlending, NoBlending, NoToneMapping, LinearSRGBColorSpace } from "three";

const RUIDO = `
vec3 azar(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
float ruido(vec3 p){ vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(dot(azar(i),f),dot(azar(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(azar(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(azar(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(azar(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(azar(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(azar(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(azar(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
const mat3 G=mat3(.00,.80,.60,-.80,.36,-.48,-.60,-.48,.64);
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<7;i++){ s+=a*ruido(p); p=G*p*2.03+7.1; a*=.5; } return s; }
float cresta(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ float n=1.-abs(ruido(p)*1.7); s+=a*n*n; p=G*p*2.1+3.7; a*=.5; } return s; }`;
const V_PLANO = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

const F_NIEBLA = RUIDO + `varying vec2 vUv;
void main(){ vec3 p=vec3(vUv*2.6,1.7), w=vec3(fbm(p+3.),fbm(p+17.),fbm(p+29.));
  gl_FragColor=vec4(smoothstep(-.12,.5,fbm(p+w*2.2)),smoothstep(-.1,.55,fbm(p*1.3+w*1.7+50.)),smoothstep(-.02,.4,fbm(p*2.8+w*3.+90.)),1.); }`;

const F_FONDO = `varying vec2 vUv; uniform sampler2D niebla; uniform vec2 res,par; uniform vec3 pl; uniform float t,entrada,bajo;
float grano(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ float asp=res.x/res.y; vec2 q=vec2((vUv.x-.5)*asp,vUv.y-.5);
  vec3 a=texture2D(niebla,q*.50+.5+par*.010+vec2(t*.0011,t*.0005)).rgb, b=texture2D(niebla,q*.31+.21-par*.018-vec2(t*.0007,-t*.0006)).rgb;
  vec2 v=(gl_FragCoord.xy-pl.xy)/pl.z; float cerca=exp(-length(v)*.42), franja=exp(-pow(dot(q-vec2(.25,.05),normalize(vec2(-.45,1.))),2.)*7.);
  vec3 col=mix(vec3(.008,.009,.011),vec3(.018,.019,.022),smoothstep(-.5,.5,q.y*.6-q.x*.25));
  float gas=a.r*b.g, masa=(.25+1.25*cerca)*(.35+.9*franja);
  col+=vec3(0.089,0.132,0.240)*gas*masa*1.3;
  col+=vec3(0.041,0.073,0.173)*b.r*a.g*masa*1.4;
  col+=vec3(0.259,0.306,0.420)*pow(gas,2.)*masa*.8;
  col+=vec3(0.369,0.438,0.600)*pow(b.r*a.g,3.)*masa*.12;
  col*=1.-.80*smoothstep(.25,.9,a.b*.6+b.b*.5);
  col=mix(col,vec3(.008,.009,.011),bajo);
  col*=mix(1.,.72,smoothstep(.4,1.15,length(q)));
  gl_FragColor=vec4(col*entrada+(grano(gl_FragCoord.xy)-.5)/200.,1.); }`;

const V_ESTRELLAS = `attribute vec4 e; varying float brillo,tono,destello; uniform vec2 par; uniform float t,dpr;
void main(){ float h=.25+.75*e.z; vec2 q=fract(e.xy+vec2(sin(t*.05*h+e.w*40.),cos(t*.043*h+e.w*71.))*.006*h+vec2(-t*.0004,t*.00022)*h+par*.013*h);
  destello=step(.955,e.w)*pow(max(sin(t*.23+e.x*60.),0.),14.);
  brillo=(.20+.80*e.z*e.z)*(.72+.28*sin(t*(.35+e.w*.9)+e.w*90.))+destello; tono=e.w;
  gl_PointSize=(1.6+3.6*e.z*e.z*e.z+destello*13.)*dpr; gl_Position=vec4(q*2.-1.,.999,1.); }`;
const F_ESTRELLAS = `varying float brillo,tono,destello; uniform float entrada;
void main(){ vec2 v=(gl_PointCoord-.5)*2.; float d=length(v), k=mix(4.,22.,destello);
  float cruz=destello*(exp(-abs(v.x)*22.)*exp(-abs(v.y)*3.5)+exp(-abs(v.y)*22.)*exp(-abs(v.x)*3.5));
  vec3 c=mix(vec3(.82,.86,.95),vec3(.70,.88,1.),step(.86,tono)); gl_FragColor=vec4(c*brillo*(exp(-d*d*k)+cruz*.6)*smoothstep(1.,.7,d)*entrada,1.); }`;



// Profundidad: lo que queda detrás del núcleo se apaga un poco, así se lee el volumen.
const PROF = `float prof(vec3 p){ vec3 w=mat3(modelMatrix)*p; return mix(.28,1.,smoothstep(-1.6,1.4,w.z/max(length(mat3(modelMatrix)*vec3(1.,0.,0.)),1e-5))); }`;
const V_ENLACE = PROF + `attribute float s; attribute vec2 k; varying float vs, vp; varying vec2 vk;
void main(){ vs=s; vk=k; vp=prof(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const F_ENLACE = `varying float vs, vp; varying vec2 vk; uniform float t, entrada, base;
void main(){ float d=fract(t*(.10+.12*vk.y)+vk.x-vs), pulso=exp(-d*14.)*step(.02,d+.02);
  float bordes=smoothstep(0.,.06,vs)*smoothstep(1.,.94,vs);
  vec3 c=vec3(0.184,0.333,0.784)*base+mix(vec3(0.616,0.729,1.),vec3(.92,.96,1.),pulso)*pulso*1.1;
  gl_FragColor=vec4(c*bordes*vp*entrada,1.); }`;
const V_PAQUETE = PROF + `attribute vec3 a, b, c; attribute vec3 f; varying float luz, tono; uniform float t, tam, dpr;
void main(){ float u=fract(f.x+t*f.y); vec3 p=mix(mix(a,b,u),mix(b,c,u),u);
  luz=sin(u*3.1415927)*prof(p); tono=f.z; gl_PointSize=tam*(.7+.6*f.z)*(.6+.4*luz); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const F_PAQUETE = `varying float luz, tono; uniform float entrada;
void main(){ float d=length(gl_PointCoord-.5)*2.; vec3 c=mix(vec3(0.616,0.729,1.),vec3(.85,.98,1.),step(.8,tono));
  gl_FragColor=vec4(c*(smoothstep(.35,.0,d)*1.3+exp(-d*5.)*.55)*smoothstep(1.,.6,d)*luz*entrada,1.); }`;
const V_NODO = PROF + `attribute float azar; varying float luz; uniform float t, tam;
void main(){ float pulso=pow(max(sin(t*(.6+azar)+azar*40.),0.),10.); luz=(.6+.4*pulso)*prof(position);
  gl_PointSize=tam*(.85+.5*pulso); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const F_NODO = `varying float luz; uniform float entrada;
void main(){ float d=length(gl_PointCoord-.5)*2.; float aro=smoothstep(.07,.0,abs(d-.42)), centro=smoothstep(.22,.0,d);
  vec3 c=vec3(0.616,0.729,1.)*(aro*.9+exp(-d*4.)*.35)+vec3(1.)*centro;
  gl_FragColor=vec4(c*smoothstep(1.,.75,d)*luz*entrada,1.); }`;
const V_NUCLEO = PROF + `attribute float azar; varying float luz; uniform float t, tam;
void main(){ vec3 n=normalize(mat3(modelMatrix)*position); float chispa=step(.965,azar)*pow(max(sin(t*1.3+azar*500.),0.),12.);
  luz=(.25+.75*smoothstep(-.3,.9,n.z))*(1.+chispa*3.); gl_PointSize=tam*(1.+chispa*1.6); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const F_NUCLEO = `varying float luz; uniform float entrada;
void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(0.616,0.729,1.)*smoothstep(1.,.2,d)*luz*.75*entrada,1.); }`;
const V_HALO = `varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const F_HALO = `varying vec2 p; uniform float entrada, t;
void main(){ float r=length(p), latido=.92+.08*sin(t*.9);
  vec3 c=vec3(0.317,0.467,0.85)*exp(-r*5.2)*.55*latido+vec3(0.616,0.729,1.)*exp(-r*14.)*.5+vec3(0.166,0.3,0.706)*exp(-r*2.2)*.12;
  gl_FragColor=vec4(c*entrada,1.); }`;

export function iniciarUniverso(canvas, { alListo = () => {}, alRendirse = () => {} } = {}) {
  let r;
  try { r = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power", stencil: false }); } catch { return null; }
  r.autoClear = false; r.toneMapping = NoToneMapping; r.outputColorSpace = LinearSRGBColorSpace;   // los shaders ya entregan color de pantalla
  const celular = innerWidth < 821, calmo = matchMedia("(prefers-reduced-motion: reduce)");
  let pausa = false; const quieto = () => pausa || calmo.matches;

  const plano = new Mesh(new PlaneGeometry(2, 2)); plano.frustumCulled = false;
  const escenaPlana = new Scene(); escenaPlana.add(plano); const camPlana = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = (vertexShader, fragmentShader, uniforms = {}, mas = {}) => new ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...mas });
  const niebla = new WebGLRenderTarget(320, 320, { wrapS: MirroredRepeatWrapping, wrapT: MirroredRepeatWrapping, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const mNiebla = material(V_PLANO, F_NIEBLA, {}, { blending: NoBlending, depthTest: false });

  const entrada = { value: 0 }, fondo = { value: 0 }, t = { value: 0 }, par = { value: new Vector2() }, res = { value: new Vector2() }, pl = { value: new Vector3() }, bajo = { value: 0 };
  const mFondo = material(V_PLANO, F_FONDO, { niebla: { value: niebla.texture }, res, par, pl, t, entrada: fondo, bajo }, { depthTest: false, depthWrite: false, blending: NoBlending });
  const luces = { depthWrite: false, depthTest: false, transparent: true, blending: AdditiveBlending };

  const escena = new Scene(), camara = new PerspectiveCamera(16, 1, 0.1, 200); camara.position.z = 20;
  const n = celular ? 130 : 330, datos = new Float32Array(n * 4).map((_, i) => (i % 4 === 2 ? Math.random() ** 1.6 : Math.random()));
  const gE = new BufferGeometry(); gE.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3)); gE.setAttribute("e", new BufferAttribute(datos, 4));
  const dpr = { value: 1 }, estrellas = new Points(gE, material(V_ESTRELLAS, F_ESTRELLAS, { par, t, dpr, entrada: fondo }, luces)); estrellas.frustumCulled = false; estrellas.renderOrder = -2; escena.add(estrellas);

  // raiz: se ubica y escala en pantalla. giro: inclinación fija y rotación lenta, para que se lea el volumen.
  const raiz = new Group(), giro = new Group(); raiz.add(giro); escena.add(raiz); giro.rotation.order = "ZXY";
  const halo = new Mesh(new PlaneGeometry(4, 4), material(V_HALO, F_HALO, { entrada, t }, luces)); halo.renderOrder = -1; raiz.add(halo);

  // Núcleo: esfera de puntos
  const NUCLEO = 0.42, nN = celular ? 520 : 900, pN = new Float32Array(nN * 3), azN = new Float32Array(nN), oro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < nN; i++) { const y = 1 - (2 * (i + 0.5)) / nN, rr = Math.sqrt(1 - y * y), a = i * oro; pN.set([Math.cos(a) * rr * NUCLEO, y * NUCLEO, Math.sin(a) * rr * NUCLEO], i * 3); azN[i] = Math.random(); }
  const gN = new BufferGeometry(); gN.setAttribute("position", new BufferAttribute(pN, 3)); gN.setAttribute("azar", new BufferAttribute(azN, 1));
  const tamN = { value: 2 }, nucleo = new Points(gN, material(V_NUCLEO, F_NUCLEO, { t, tam: tamN, entrada }, luces)); nucleo.frustumCulled = false; giro.add(nucleo);

  // Anillos de nodos (radio, inclinación, cantidad)
  const ANILLOS = celular ? [[0.95, 0.10, 6], [1.42, -0.16, 9], [1.92, 0.22, 12]] : [[0.95, 0.10, 8], [1.42, -0.16, 12], [1.92, 0.22, 16]];
  const eje = new Vector3(1, 0, 0), nodos = ANILLOS.map(([radio, inc, cant], i) => Array.from({ length: cant }, (_, j) => {
    const a = (j / cant) * Math.PI * 2 + i * 0.5 + (Math.random() - 0.5) * 0.18;
    return new Vector3(Math.cos(a) * radio, Math.sin(a * 2 + i) * 0.06, Math.sin(a) * radio).applyAxisAngle(eje, inc);
  }));
  const todos = nodos.flat(), pNo = new Float32Array(todos.length * 3), azNo = new Float32Array(todos.length);
  todos.forEach((v, i) => { pNo.set([v.x, v.y, v.z], i * 3); azNo[i] = Math.random(); });
  const gNo = new BufferGeometry(); gNo.setAttribute("position", new BufferAttribute(pNo, 3)); gNo.setAttribute("azar", new BufferAttribute(azNo, 1));
  const tamNo = { value: 10 }, puntosNodo = new Points(gNo, material(V_NODO, F_NODO, { t, tam: tamNo, entrada }, luces)); puntosNodo.frustumCulled = false; giro.add(puntosNodo);

  // Enlaces curvos: de afuera hacia adentro (anillo externo → medio → interno → núcleo), más el contorno de cada anillo.
  const curvas = [];
  const cercano = (v, lista) => lista.reduce((m, w) => (w.distanceToSquared(v) < m.distanceToSquared(v) ? w : m));
  const arco = (p0, p2, alto) => { const p1 = p0.clone().add(p2).multiplyScalar(0.5); p1.y += alto; p1.multiplyScalar(1.08); return [p0, p1, p2]; };
  for (const v of nodos[0]) curvas.push(arco(v, v.clone().normalize().multiplyScalar(NUCLEO * 1.02), 0.12 * Math.sign(v.y + 0.001)));
  for (let i = 1; i < nodos.length; i++) for (const v of nodos[i]) curvas.push(arco(v, cercano(v, nodos[i - 1]), (Math.random() - 0.5) * 0.3));
  const contorno = [];
  for (const anillo of nodos) anillo.forEach((v, j) => { const w = anillo[(j + 1) % anillo.length]; const m = v.clone().add(w).multiplyScalar(0.5); m.multiplyScalar(v.length() / Math.max(m.length(), 1e-5)); contorno.push([v, m, w]); });
  const SEG = 40, bez = (c, u, o = new Vector3()) => o.copy(c[0]).multiplyScalar((1 - u) ** 2).addScaledVector(c[1], 2 * (1 - u) * u).addScaledVector(c[2], u * u);
  function lineas(lista, base) {
    const pos = new Float32Array(lista.length * SEG * 6), s = new Float32Array(lista.length * SEG * 2), k = new Float32Array(lista.length * SEG * 4), a = new Vector3(), b = new Vector3();
    lista.forEach((c, i) => { const kx = Math.random(), ky = Math.random(); for (let j = 0; j < SEG; j++) { const q = (i * SEG + j); bez(c, j / SEG, a); bez(c, (j + 1) / SEG, b); pos.set([a.x, a.y, a.z, b.x, b.y, b.z], q * 6); s.set([j / SEG, (j + 1) / SEG], q * 2); k.set([kx, ky, kx, ky], q * 4); } });
    const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(pos, 3)); g.setAttribute("s", new BufferAttribute(s, 1)); g.setAttribute("k", new BufferAttribute(k, 2));
    const l = new LineSegments(g, material(V_ENLACE, F_ENLACE, { t, entrada, base: { value: base } }, luces)); l.frustumCulled = false; giro.add(l);
  }
  lineas(curvas, 0.8); lineas(contorno, 0.45);

  // Paquetes de datos que viajan por los enlaces
  const porCurva = celular ? 1 : 2, nPq = curvas.length * porCurva, A = new Float32Array(nPq * 3), B = new Float32Array(nPq * 3), C = new Float32Array(nPq * 3), F = new Float32Array(nPq * 3);
  curvas.forEach((c, i) => { for (let j = 0; j < porCurva; j++) { const q = i * porCurva + j; A.set([c[0].x, c[0].y, c[0].z], q * 3); B.set([c[1].x, c[1].y, c[1].z], q * 3); C.set([c[2].x, c[2].y, c[2].z], q * 3); F.set([Math.random(), 0.07 + Math.random() * 0.1, Math.random()], q * 3); } });
  const gPq = new BufferGeometry(); gPq.setAttribute("position", new BufferAttribute(new Float32Array(nPq * 3), 3));
  gPq.setAttribute("a", new BufferAttribute(A, 3)); gPq.setAttribute("b", new BufferAttribute(B, 3)); gPq.setAttribute("c", new BufferAttribute(C, 3)); gPq.setAttribute("f", new BufferAttribute(F, 3));
  const tamPq = { value: 8 }, paquetes = new Points(gPq, material(V_PAQUETE, F_PAQUETE, { t, tam: tamPq, dpr, entrada }, luces)); paquetes.frustumCulled = false; giro.add(paquetes);

  let calidad = 1, ancho = 0, alto = 0, reloj = 0, previo = 0, id = 0, muerto = false, listo = false, abre = 0, muestras = 0, lentos = 0, sitio = null;
  const medir = () => { ancho = innerWidth; alto = innerHeight; r.setPixelRatio(calidad); r.setSize(ancho, alto, false); dpr.value = calidad; res.value.set(ancho * calidad, alto * calidad); camara.aspect = ancho / alto; camara.updateProjectionMatrix(); };
  calidad = Math.min(devicePixelRatio || 1, 1.5); medir();

  function pintar(mat, destino) { plano.material = mat; r.setRenderTarget(destino); r.render(escenaPlana, camPlana); }
  function calcular() { if (!listo) { pintar(mNiebla, niebla); mNiebla.dispose(); listo = true; alListo(); } return listo; }
  // El núcleo queda fijo en el centro del área de contenido: gira solo, pero no se mueve al bajar la página ni con el mouse.
  // En el Dashboard (que tiene [data-planeta]) se ve un poco más; en las demás páginas queda muy tenue para no estorbar la lectura.
  function destino() {
    const lado = ancho > 1000 ? 232 : ancho > 760 ? 76 : 0, w = ancho - lado, enInicio = !!document.querySelector("[data-planeta]");
    return { x: lado + w / 2, y: alto * (ancho > 760 ? 0.44 : 0.4), r: Math.min(w, alto) * (ancho > 760 ? 0.24 : 0.235), b: document.querySelector("[data-nexo]") ? 0 : (enInicio ? 0.9 : 0.34) * (ancho > 760 ? 1 : 0.85) };
  }

  function dibujar(dt) {
    calcular(); const d = destino(), paso = quieto() || !sitio ? 1 : 1 - Math.exp(-dt * 3.2);
    sitio ??= { ...d }; for (const k of ["x", "y", "r", "b"]) sitio[k] += (d[k] - sitio[k]) * paso;
    t.value = reloj; fondo.value = quieto() ? 1 : Math.min(1, reloj / 1.2);
    abre = quieto() ? 1 : Math.min(1, abre + dt / 2.2); entrada.value = abre * abre * (3 - 2 * abre) * sitio.b;
    const x = sitio.x, y = sitio.y;
    pl.value.set(x * calidad, (alto - y) * calidad, sitio.r * calidad);
    const u = (2 * camara.position.z * Math.tan((camara.fov * Math.PI) / 360)) / alto;   // unidades 3D por píxel
    raiz.position.set((x - ancho / 2) * u, (alto / 2 - y) * u, 0); raiz.scale.setScalar(sitio.r * u * (0.9 + 0.1 * abre));
    giro.rotation.set(0.42, 0.6 + reloj * 0.045, -0.14);
    const px = sitio.r * calidad;
    tamN.value = Math.max(1.4, px * (celular ? 0.012 : 0.0095)); tamNo.value = Math.max(9, px * 0.085); tamPq.value = Math.max(6, px * 0.06);
    raiz.visible = y + sitio.r * 2.4 > 0;
    r.setRenderTarget(null); r.clear(); pintar(mFondo, null); r.render(escena, camara);
  }
  function cuadro(ahora) {
    id = 0; if (muerto || document.hidden) return;
    const pasa = ahora - previo, limite = 32;   // 30 cuadros por segundo: suficiente para un giro lento
    if (pasa >= limite - 3) {
      const dt = Math.min(0.1, pasa / 1000); previo = ahora; if (!quieto()) reloj += dt;
      if (listo && !quieto()) { muestras++; if (pasa > 55) lentos++; if (muestras === 40) { if (lentos > 20) { if (calidad > 0.7) { calidad *= 0.72; medir(); } else { pausa = true; alRendirse(); } } muestras = lentos = 0; } }
      dibujar(dt);
    }
    if (!quieto() || !listo) seguir();
  }
  const seguir = () => { if (!id && !muerto) id = requestAnimationFrame(cuadro); };
  const oir = [[window, "resize", () => { medir(); seguir(); }], [document, "visibilitychange", seguir], [calmo, "change", seguir],
    [canvas, "webglcontextlost", (e) => { e.preventDefault(); muerto = true; alRendirse(); canvas.style.display = "none"; }]];
  oir.forEach(([o, q, f]) => o.addEventListener(q, f, { passive: q !== "webglcontextlost" })); seguir();
  return {
    pausar(si) { pausa = si; seguir(); },
    parar() { muerto = true; cancelAnimationFrame(id); oir.forEach(([o, q, f]) => o.removeEventListener(q, f)); r.dispose(); niebla.dispose(); },
  };
}
