// Nexus orbital de Mensajes (Three.js): un núcleo de energía, tres órbitas donde cada punto es una persona (más cerca = más urgente)
// y una conexión viva por canal que baja hasta el núcleo. Una unidad 3D equivale a un píxel, así los retratos HTML calzan con la escena.
// No recibe datos personales: solo niveles y posiciones.
import { WebGLRenderer, Scene, PerspectiveCamera, Mesh, Group, Points, LineLoop, SphereGeometry, PlaneGeometry, RingGeometry, BufferGeometry, BufferAttribute, ShaderMaterial, AdditiveBlending, NormalBlending, DoubleSide, Color, Vector3 } from "three";

const RUIDO = `vec3 az(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
float ru(vec3 p){ vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(dot(az(i),f),dot(az(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(az(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(az(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(az(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(az(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(az(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(az(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
float fb(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*ru(p); p=p*2.03+4.1; a*=.5; } return s; }`;

// Núcleo: vidrio oscuro con filamentos de energía por dentro y un filo de luz.
const V_NUCLEO = `varying vec3 vn, vp; void main(){ vn=normalize(normalMatrix*normal); vp=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const F_NUCLEO = RUIDO + `varying vec3 vn, vp; uniform float t, golpe, carga, entra; uniform vec3 frio, calido;
void main(){ float f=1.-clamp(vn.z,0.,1.); vec3 q=vp*1.7+vec3(0.,t*.05,t*.03); float w=fb(q+vec3(fb(q*1.4+t*.05),fb(q*1.3+9.),0.)*1.6);
  float hilo=pow(1.-clamp(abs(w)*5.2,0.,1.),5.), velo=smoothstep(-.25,.45,w);
  vec3 c=mix(vec3(.010,.013,.022),vec3(.030,.052,.115),velo);
  c+=frio*hilo*(.42+.9*golpe)*(.35+.65*f);
  float filo=pow(f,3.2); c+=mix(frio,vec3(.86,.92,1.),pow(f,7.))*filo*(1.05+golpe*1.2);
  float abajo=smoothstep(.15,-.95,vn.y+vn.x*.25); c+=calido*pow(f,2.1)*abajo*carga*1.15;
  vec3 h=normalize(vec3(-.42,.62,.66)); c+=vec3(.75,.84,1.)*pow(max(dot(vn,h),0.),46.)*.55; c+=vec3(.35,.48,.85)*pow(max(dot(vn,h),0.),7.)*.10;
  gl_FragColor=vec4(c,entra); }`;

const V_UV = `varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const F_HALO = `varying vec2 u; uniform float golpe, carga, entra, t; uniform vec3 frio, calido;
void main(){ float d=length(u)*4.; float g=exp(-max(d-1.,0.)*1.9)*.34+exp(-max(d-1.,0.)*9.)*.42; g*=smoothstep(4.,2.4,d);
  float a=smoothstep(.3,-1.,u.y*2.2); vec3 c=mix(frio,calido,a*carga*.55); gl_FragColor=vec4(c*g*(.75+.05*sin(t*.9)+golpe*.9)*entra,1.); }`;
// Ondas que salen del núcleo: una suave como latido y una fuerte cuando llega un mensaje.
const F_ONDA = `varying vec2 u; uniform float fase, fuerza, entra; uniform vec3 frio; void main(){ float d=length(u), r=mix(.16,1.,fase); float l=exp(-pow((d-r)*46.,2.))+.28*exp(-max(r-d,0.)*14.)*step(d,r); gl_FragColor=vec4(frio*l*fuerza*pow(1.-fase,1.7)*entra,1.); }`;

// Órbitas: pista muy tenue, graduación fina y un cometa de luz.
const V_ANILLO = `varying vec2 q; varying float z; void main(){ q=position.xy; vec4 m=modelMatrix*vec4(position,1.); z=m.z; gl_Position=projectionMatrix*viewMatrix*m; }`;
const F_ANILLO = `varying vec2 q; varying float z; uniform float t, r0, r1, vel, marcas, entra, alto; uniform vec3 color;
void main(){ float d=length(q), a=atan(q.y,q.x), px=fwidth(d); float k=(d-r0)/(r1-r0);
  float pista=smoothstep(0.,.5,k)*smoothstep(1.,.5,k)*.055;
  float eje=1.-smoothstep(0.,px*1.3,abs(d-mix(r0,r1,.5)));
  float cola=fract((a/6.2831853)-t*vel); cola=pow(cola,7.)*smoothstep(1.,.988,cola);
  float m=abs(fract(a/6.2831853*marcas)-.5)*6.2831853*d/marcas, largo=step(.93,k)*step(k,1.); float raya=(1.-smoothstep(px*.4,px*1.2,abs(m-3.1415927*d/marcas*1.)))*largo;
  float fondo=mix(.30,1.,smoothstep(-alto,alto,z));
  float l=pista+eje*(.17+1.25*cola)+cola*pista*1.6+raya*.34; l+=exp(-abs(d-mix(r0,r1,.5))*.16)*cola*.42;
  gl_FragColor=vec4(color*l*fondo*entra,1.); }`;

const V_GENTE = `attribute vec4 e; attribute vec3 tinte; varying vec3 c; varying float luz; uniform float t, dpr, alto, golpe;
void main(){ float a=e.x+t*e.w; vec3 p=vec3(cos(a)*e.y,sin(a)*e.y,e.z); vec4 m=modelMatrix*vec4(p,1.); float f=smoothstep(-alto,alto,m.z);
  luz=mix(.26,1.,f)*(.80+.20*sin(t*1.1+e.x*31.)); c=tinte; gl_PointSize=(tinte.r>.9?13.:9.)*dpr*mix(.62,1.12,f); gl_Position=projectionMatrix*viewMatrix*m; }`;
const F_GENTE = `varying vec3 c; varying float luz; uniform float entra; void main(){ float d=length(gl_PointCoord-.5)*2.; float n=smoothstep(.36,.22,d), g=exp(-d*d*5.)*.42*smoothstep(1.,.6,d); gl_FragColor=vec4((c*(n+g)+vec3(.35)*n*n)*luz*entra,1.); }`;

// Conexiones: hilo de luz desde cada canal hasta el núcleo, con paquetes que viajan.
const V_HILO = `attribute float s, l; varying float vs, vl; void main(){ vs=s; vl=l; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const F_HILO = `varying float vs, vl; uniform float t, viva, semilla, envio, entra; uniform vec3 frio;
float paq(float x,float w){ float d=x-vs; return exp(-pow(d*w,2.))+step(0.,d)*exp(-d*w*.32)*.5; }
void main(){ float x=abs(vl)*11.; float n=exp(-x*x*.9), g=exp(-x*.42)*.20; float punta=smoothstep(0.,.05,vs)*smoothstep(1.,.93,vs);
  float quieta=n*step(.5,fract(vs*26.))*.13;
  float p=paq(fract(t*.17+semilla),26.)+paq(fract(t*.17+semilla+.47),30.)*.8;
  float activa=n*.30+g*.55+p*(n*1.3+g*1.5); float llega=envio>=0.?paq(envio*1.1,15.)*(n*3.4+g*4.6):0.;
  gl_FragColor=vec4((mix(vec3(.42,.47,.58)*quieta,frio*activa,viva)+vec3(.92,.96,1.)*llega)*punta*entra,1.); }`;

const FRIO = new Color(0.36, 0.56, 1), CALIDO = new Color(1, 0.62, 0.24);
const TINTES = { rayo: [1, 0.66, 0.3], espera: [0.46, 0.64, 1], calma: [0.3, 0.35, 0.46] };
const azar = (n) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };

export function iniciarNexo(lienzo, o) {
  let r; try { r = new WebGLRenderer({ canvas: lienzo, alpha: true, antialias: true, powerPreference: "low-power" }); } catch { return null; }
  r.setClearColor(0, 0);
  const escena = new Scene(), camara = new PerspectiveCamera(26, 1, 10, 9000), centro = new Group(), sistema = new Group(); escena.add(centro); centro.add(sistema);
  const U = { t: { value: 0 }, golpe: { value: 0 }, carga: { value: o.carga }, entra: { value: 0 }, frio: { value: FRIO }, calido: { value: CALIDO }, dpr: { value: 1 }, alto: { value: 100 } };
  // La luz se suma con alfa propio: sobre un lienzo transparente no deja recuadros negros.
  const mat = (v, f, u, luz = true) => new ShaderMaterial({ vertexShader: v, premultipliedAlpha: luz, fragmentShader: luz ? f.replace(/}\s*$/, " vec3 fin=gl_FragColor.rgb; gl_FragColor.a=clamp(max(fin.r,max(fin.g,fin.b)),0.,1.); }") : f, uniforms: u, transparent: true, depthWrite: !luz, blending: luz ? AdditiveBlending : NormalBlending, side: DoubleSide });

  const nucleo = new Mesh(new SphereGeometry(1, 72, 48), mat(V_NUCLEO, F_NUCLEO, U, false)); nucleo.renderOrder = 1; centro.add(nucleo);
  const plano = new PlaneGeometry(2, 2), halo = new Mesh(plano, mat(V_UV, F_HALO, U)); halo.renderOrder = 0; halo.material.depthTest = false; centro.add(halo);
  const ondas = [0, 1].map(() => { const u = { ...U, fase: { value: 1 }, fuerza: { value: 0 } }, m = new Mesh(plano, mat(V_UV, F_ONDA, u)); m.renderOrder = 2; m.material.depthTest = false; m.visible = false; centro.add(m); return { m, u }; });
  const bandas = [[1.98, 0.021, 72], [2.78, -0.014, 120], [3.62, 0.009, 180]].map(([rad, vel, marcas], i) => {
    const u = { ...U, r0: { value: 0 }, r1: { value: 1 }, vel: { value: vel * 2 }, marcas: { value: marcas }, color: { value: i ? FRIO : new Color(0.62, 0.72, 1) } }, m = new Mesh(undefined, mat(V_ANILLO, F_ANILLO, u)); m.renderOrder = 3; sistema.add(m); return { m, u, rad };
  });
  // Dos aros de armadura, inclinados distinto: dan volumen y giran muy despacio.
  const aros = [[1.34, 1.12, 0.35], [1.46, -0.9, -0.5]].map(([rad, x, y]) => { const p = []; for (let i = 0; i < 160; i++) { const a = (i / 160) * Math.PI * 2; p.push(Math.cos(a) * rad, Math.sin(a) * rad, 0); }
    const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    const m = new LineLoop(g, mat(`varying float a; void main(){ a=atan(position.y,position.x); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, `varying float a; uniform float t, entra; uniform vec3 frio; void main(){ gl_FragColor=vec4(mix(frio,vec3(1.),.35)*(.10+.55*pow(.5+.5*cos(a-t*.35),6.))*entra,1.); }`, U)); m.rotation.set(x, y, 0); m.renderOrder = 3; centro.add(m); return m; });

  let gente = null, W = 1, H = 1, R = 80, cx = 0, cy = 0, ultima = "";
  function poner(ps, carga) {
    U.carga.value = carga; if (gente) { gente.geometry.dispose(); sistema.remove(gente); }
    const e = new Float32Array(ps.length * 4), c = new Float32Array(ps.length * 3), banda = { rayo: 0, espera: 1, calma: 2 };
    ps.forEach((p, i) => { const b = banda[p.nivel], a = azar(i + 1), h = azar(i + 77), k = azar(i + 311); e.set([a * 6.2832, bandas[b].rad + (k - 0.5) * [0.36, 0.5, 0.62][b], (h - 0.5) * 0.16, [0.034, -0.022, 0.014][b] * (0.8 + 0.4 * h)], i * 4); c.set(TINTES[p.nivel], i * 3); });
    const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(ps.length * 3), 3)); g.setAttribute("e", new BufferAttribute(e, 4)); g.setAttribute("tinte", new BufferAttribute(c, 3));
    gente = new Points(g, mat(V_GENTE, F_GENTE, U)); gente.frustumCulled = false; gente.renderOrder = 4; sistema.add(gente);
  }

  const N = 72; let hilos = [];
  function trazar() {
    const cs = o.conexiones(), firma = cs.map((c) => `${Math.round(c.x)},${Math.round(c.y)},${c.viva}`).join("|") + `|${Math.round(cx)},${Math.round(cy)},${Math.round(R)}`;
    if (firma === ultima) return; ultima = firma;
    cs.forEach((c, i) => {
      const x0 = c.x - W / 2, y0 = H / 2 - c.y, x3 = cx + Math.max(-0.62, Math.min(0.62, (x0 - cx) / (W * 0.62))) * R, y3 = cy + Math.sqrt(Math.max(0, R * R - (x3 - cx) ** 2)) * 0.98, dy = y0 - y3;
      const P = (s, a, b, cc, d) => (1 - s) ** 3 * a + 3 * (1 - s) ** 2 * s * b + 3 * (1 - s) * s * s * cc + s ** 3 * d;
      const pos = new Float32Array(N * 6), s = new Float32Array(N * 2), l = new Float32Array(N * 2), idx = [];
      for (let j = 0; j < N; j++) { const q = j / (N - 1), e = 0.004, X = (k) => P(k, x0, x0, x3 + (x3 - cx) * 0.7, x3), Y = (k) => P(k, y0, y0 - dy * 0.62, y3 + dy * 0.45, y3);
        let tx = X(Math.min(1, q + e)) - X(Math.max(0, q - e)), ty = Y(Math.min(1, q + e)) - Y(Math.max(0, q - e)); const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
        for (const k of [0, 1]) { const w = (k ? 1 : -1) * 11; pos.set([X(q) - ty * w, Y(q) + tx * w, R * 1.05], (j * 2 + k) * 3); s[j * 2 + k] = q; l[j * 2 + k] = k ? 1 : -1; } if (j) { const b = j * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); } }
      const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(pos, 3)); g.setAttribute("s", new BufferAttribute(s, 1)); g.setAttribute("l", new BufferAttribute(l, 1)); g.setIndex(idx);
      if (!hilos[i]) { const u = { ...U, viva: { value: 0 }, semilla: { value: azar(i + 5) }, envio: { value: -1 } }, m = new Mesh(g, mat(V_HILO, F_HILO, u)); m.frustumCulled = false; m.renderOrder = 5; m.material.depthTest = false; escena.add(m); hilos[i] = { m, u, sale: -1 }; }
      else { hilos[i].m.geometry.dispose(); hilos[i].m.geometry = g; }
      hilos[i].u.viva.value = c.viva ? 1 : 0;
    });
  }

  function medir() {
    const w = lienzo.clientWidth, h = lienzo.clientHeight; if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2) * calidad, cel = w < 620; U.dpr.value = dpr; W = w; H = h; r.setPixelRatio(dpr); r.setSize(w, h, false);
    // La perspectiva se corrige para que el plano z=0 mida lo mismo en píxeles y en unidades.
    camara.aspect = w / h; camara.position.z = h / 2 / Math.tan((camara.fov * Math.PI) / 360); camara.updateProjectionMatrix();
    R = Math.min(cel ? w * 0.19 : w * 0.105, h * 0.172, 98); cx = 0; cy = H / 2 - h * 0.56;
    centro.position.set(cx, cy, 0); nucleo.scale.setScalar(R); halo.scale.setScalar(R * 4); aros.forEach((a) => a.scale.setScalar(R)); ondas.forEach((k) => k.m.scale.setScalar(R * 4.2));
    const ancho = Math.min(1.12, (w * (cel ? 0.62 : 0.5)) / (R * 3.85)); sistema.scale.setScalar(R); sistema.userData.k = ancho; sistema.scale.set(R * ancho, R * ancho, R);
    U.alto.value = R * 1.3; bandas.forEach((b) => { b.u.r0.value = b.rad - 0.19; b.u.r1.value = b.rad + 0.19; if (!b.m.userData.ok) { b.m.geometry = new RingGeometry(b.rad - 0.21, b.rad + 0.21, 220, 1); b.m.userData.ok = true; } });
    o.alMedir(w / 2, h / 2 - cy, R); trazar();
  }

  let calidad = 1, id = 0, previo = 0, t = 0, muerto = false, enPantalla = true, frenado = false, giro = 0, latido = 1.4, lentos = 0, cuenta = 0; const v = new Vector3(), onda = [-1, -1];
  sistema.rotation.set(-1.16, 0.13, 0);
  function retratos() {
    sistema.updateMatrixWorld();
    for (let i = 0; i < o.retratos; i++) { const a = (i / o.retratos) * Math.PI * 2 + giro + 0.5, rad = W < 620 ? 2.36 : i % 2 ? 2.98 : 2.5; v.set(Math.cos(a) * rad, Math.sin(a) * rad, 0).applyMatrix4(sistema.matrixWorld);
      const prof = Math.min(1, Math.max(0, 0.5 + v.z / (R * 3.2))); v.project(camara); o.alMover(i, ((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H, prof); }
  }
  function cuadro(ahora) {
    id = 0; if (muerto || document.hidden || !enPantalla) return;
    const pasa = ahora - previo;
    if (pasa >= 30 || o.quieto) {
      const dt = Math.min(0.08, pasa / 1000); previo = ahora; if (!o.quieto) t += dt; U.t.value = t; U.entra.value = o.quieto ? 1 : Math.min(1, U.entra.value + dt / 1.1);
      if (!frenado && !o.quieto) giro += dt * 0.035;
      U.golpe.value *= Math.exp(-dt * 2.4); aros[0].rotation.z = t * 0.06; aros[1].rotation.z = -t * 0.045; nucleo.rotation.y = t * 0.05;
      if (!o.quieto && t > latido) { onda[0] = 0; latido = t + 4.6; }
      ondas.forEach((k, i) => { if (onda[i] < 0) return; onda[i] += dt / (i ? 1.5 : 3.2); k.m.visible = onda[i] < 1; k.u.fase.value = Math.min(1, onda[i]); k.u.fuerza.value = i ? 1.15 : 0.16; if (onda[i] >= 1) onda[i] = -1; });
      hilos.forEach((h) => { if (h.sale < 0) return; h.sale += dt / 0.95; h.u.envio.value = h.sale * h.sale * (3 - 2 * h.sale); if (h.sale >= 1) { h.sale = -1; h.u.envio.value = -1; U.golpe.value = 1; onda[1] = 0; } });
      retratos(); r.render(escena, camara);
      // Si el equipo va corto, baja la resolución antes que la fluidez.
      if (!o.quieto && ++cuenta > 20) { if (pasa > 60) lentos++; if (cuenta === 60) { if (lentos > 22 && calidad > 0.6) { calidad *= 0.75; medir(); } cuenta = lentos = 0; } }
    }
    if (!o.quieto) seguir();
  }
  const seguir = () => { if (!id && !muerto) id = requestAnimationFrame(cuadro); };
  const io = new IntersectionObserver(([e]) => { enPantalla = e.isIntersecting; if (enPantalla) seguir(); }), ro = new ResizeObserver(() => { medir(); seguir(); });
  const perdida = (e) => { e.preventDefault(); muerto = true; o.alPerder?.(); };
  poner(o.puntos, o.carga); medir(); ro.observe(lienzo); io.observe(lienzo); document.addEventListener("visibilitychange", seguir); lienzo.addEventListener("webglcontextlost", perdida); seguir();
  return {
    recibir(i) { if (o.quieto) return; if (hilos[i]) hilos[i].sale = 0; }, latir() { if (!o.quieto) { U.golpe.value = 0.8; onda[1] = 0; } }, detener(si) { frenado = si; },
    poner(p, c) { poner(p, c); seguir(); },
    parar() { muerto = true; cancelAnimationFrame(id); io.disconnect(); ro.disconnect(); document.removeEventListener("visibilitychange", seguir); lienzo.removeEventListener("webglcontextlost", perdida); escena.traverse((x) => { x.geometry?.dispose(); x.material?.dispose(); }); r.dispose(); },
  };
}
