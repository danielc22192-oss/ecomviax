// Universo de ECOMVIA Orbital Intelligence: Tierra de noche con luces de ciudades, malla de puntos, nebulosa, órbitas, lunas y estrellas con Three.js.
// Lo usa _componentes/Universo.tsx, que lo carga aparte solo en el navegador. Sin datos: es pura decoración.
// Relieve, nubes y nebulosa se calculan una sola vez en texturas; después cada cuadro solo las lee.
import { WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, Mesh, Group, Points, PlaneGeometry, SphereGeometry, TubeGeometry, Curve, BufferGeometry, BufferAttribute, ShaderMaterial, WebGLRenderTarget, Vector2, Vector3, Matrix3, RepeatWrapping, MirroredRepeatWrapping, ClampToEdgeWrapping, LinearFilter, AdditiveBlending, NoBlending, NoToneMapping, LinearSRGBColorSpace } from "three";

const RUIDO = `
vec3 azar(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
float ruido(vec3 p){ vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(dot(azar(i),f),dot(azar(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(azar(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(azar(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(azar(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(azar(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(azar(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(azar(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
const mat3 G=mat3(.00,.80,.60,-.80,.36,-.48,-.60,-.48,.64);
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<7;i++){ s+=a*ruido(p); p=G*p*2.03+7.1; a*=.5; } return s; }
float cresta(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ float n=1.-abs(ruido(p)*1.7); s+=a*n*n; p=G*p*2.1+3.7; a*=.5; } return s; }`;
const V_PLANO = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

const F_MAPA = RUIDO + `varying vec2 vUv;
void main(){ float lon=vUv.x*6.2831853, lat=(vUv.y-.5)*3.1415927;
  vec3 d=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));
  vec3 w=vec3(fbm(d*1.6+4.),fbm(d*1.6+19.),fbm(d*1.6+41.));
  float c=fbm(d*1.7+w*1.5+2.)+.01;
  float tierra=smoothstep(-.02,.035,c);
  float relieve=.12+.62*cresta(d*3.2+w*1.1)*smoothstep(-.12,.26,c)+.30*fbm(d*16.)+.12*fbm(d*44.);
  float giro=.55*sin(d.y*7.+w.x*4.); vec3 q=vec3(d.x*cos(giro)-d.z*sin(giro),d.y,d.x*sin(giro)+d.z*cos(giro));
  vec3 q2=q*vec3(1.7,3.4,1.7)+w*1.7;
  float nubes=smoothstep(.0,.46,fbm(q2+fbm(q2*1.7+5.)*1.3)+.22*fbm(q*11.+w*3.));
  float luces=tierra*smoothstep(.12,.42,fbm(d*5.+30.)+.12)*smoothstep(.20,.5,ruido(d*90.)+.4*ruido(d*170.));
  gl_FragColor=vec4(clamp(relieve,0.,1.),tierra,nubes,luces); }`;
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

const V_PLANETA = `varying vec3 vN; void main(){ vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const V_HALO = `varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const F_HALO = `varying vec2 p; uniform vec3 luz; uniform float entrada;
void main(){ float f=max(length(p)-1.,0.), lado=smoothstep(-.8,.95,dot(normalize(p+1e-5),normalize(luz.xy)));
  vec3 c=(vec3(0.616,0.729,1.000)*.35+vec3(0.554,0.656,0.900)*.75)*exp(-f*30.)*lado*.9+vec3(0.317,0.467,0.850)*exp(-f*7.)*(.05+.34*lado)+vec3(0.166,0.300,0.706)*exp(-f*2.6)*(.04+.15*lado);
  gl_FragColor=vec4(c*smoothstep(1.55,.7,f)*entrada,1.); }`;
const V_ORBITA = `varying float ang; varying float z; void main(){ ang=uv.x*6.2831853; vec4 w=modelMatrix*vec4(position,1.); z=normalize(mat3(modelMatrix)*position).z; gl_Position=projectionMatrix*viewMatrix*w; }`;
const F_ORBITA = `varying float ang; varying float z; uniform float fase,sentido,entrada;
void main(){ float d=fract((fase-ang)*sentido/6.2831853), estela=exp(-d*8.);
  vec3 c=mix(vec3(0.224,0.329,0.600)*.42,vec3(0.616,0.729,1.000)*1.2,estela)*mix(.40,1.,smoothstep(-.6,.6,z)); gl_FragColor=vec4(c*entrada,1.); }`;
const V_BRILLO = `uniform float tam; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(0.,0.,0.,1.); gl_PointSize=tam; }`;
const F_BRILLO = `uniform float entrada; void main(){ float d=length(gl_PointCoord-.5)*2.; vec3 c=vec3(1.)*smoothstep(.17,.08,d)+vec3(0.616,0.729,1.000)*exp(-d*4.5)*smoothstep(1.,.5,d); gl_FragColor=vec4(c*entrada,1.); }`;
const F_LUNA = RUIDO + `varying vec3 vN; uniform vec3 luz,tinte; uniform float entrada;
void main(){ vec3 n=normalize(vN); float k=.55+.8*fbm(n*4.+tinte*9.); float l=max(dot(n,normalize(luz)),0.); gl_FragColor=vec4(1.-exp(-tinte*k*(l*2.4+.02)),entrada); }`;
const V_ESTRELLAS = `attribute vec4 e; varying float brillo,tono,destello; uniform vec2 par; uniform float t,dpr;
void main(){ float h=.25+.75*e.z; vec2 q=fract(e.xy+vec2(sin(t*.05*h+e.w*40.),cos(t*.043*h+e.w*71.))*.006*h+vec2(-t*.0004,t*.00022)*h+par*.013*h);
  destello=step(.955,e.w)*pow(max(sin(t*.23+e.x*60.),0.),14.);
  brillo=(.20+.80*e.z*e.z)*(.72+.28*sin(t*(.35+e.w*.9)+e.w*90.))+destello; tono=e.w;
  gl_PointSize=(1.6+3.6*e.z*e.z*e.z+destello*13.)*dpr; gl_Position=vec4(q*2.-1.,.999,1.); }`;
const F_ESTRELLAS = `varying float brillo,tono,destello; uniform float entrada;
void main(){ vec2 v=(gl_PointCoord-.5)*2.; float d=length(v), k=mix(4.,22.,destello);
  float cruz=destello*(exp(-abs(v.x)*22.)*exp(-abs(v.y)*3.5)+exp(-abs(v.y)*22.)*exp(-abs(v.x)*3.5));
  vec3 c=mix(vec3(.82,.86,.95),vec3(.70,.88,1.),step(.86,tono)); gl_FragColor=vec4(c*brillo*(exp(-d*d*k)+cruz*.6)*smoothstep(1.,.7,d)*entrada,1.); }`;


const V_PUNTOS = `attribute float azar; varying float luz, tierra, frente; uniform sampler2D mapa; uniform mat3 suelo; uniform vec3 luzDir; uniform float tam, t;
const float PI=3.1415927;
void main(){ vec3 n=normalize(mat3(modelMatrix)*position); vec3 s=suelo*n; vec2 u=vec2(atan(s.z,s.x)/(2.*PI),asin(clamp(s.y,-1.,1.))/PI+.5);
  vec4 m=texture2D(mapa,u); tierra=m.g; frente=n.z;
  float pulso=step(.985,azar)*pow(max(sin(t*.8+azar*300.),0.),8.);
  luz=(.35+.65*smoothstep(-.4,.8,dot(n,normalize(luzDir))))*(1.+pulso*2.5);
  vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=tam*mix(.45,1.15,tierra)*(1.+pulso*1.5); }`;
const F_PUNTOS = `varying float luz, tierra, frente; uniform float entrada;
void main(){ if(frente<-.02) discard; float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.35,d);
  vec3 c=mix(vec3(0.205,0.302,0.550)*.32,vec3(0.616,0.729,1.000)*1.15,tierra)*luz*mix(.35,1.,smoothstep(-.02,.5,frente));
  gl_FragColor=vec4(c*a*entrada*.35,1.); }`;
const F_NUCLEO = `varying vec3 vN; uniform sampler2D mapa; uniform mat3 suelo,cielo; uniform vec3 luz; uniform float entrada;
const float PI=3.1415927;
vec2 donde(vec3 d){ return vec2(atan(d.z,d.x)/(2.*PI),asin(clamp(d.y,-1.,1.))/PI+.5); }
void main(){ vec3 n=normalize(vN), L=normalize(luz), V=vec3(0.,0.,1.), s=suelo*n, sl=suelo*L, sn=cielo*n, cl=cielo*L;
  vec2 u=donde(s); vec4 m=texture2D(mapa,u); float e=1./1300.;
  vec3 este=normalize(vec3(-s.z,0.,s.x)+1e-5), norte=cross(este,s);
  float hx=texture2D(mapa,u+vec2(e,0.)).r-m.r, hy=texture2D(mapa,u+vec2(0.,e*2.)).r-m.r;
  vec3 ns=normalize(s-(este*hx+norte*hy)*mix(.7,3.2,m.g));
  float crudo=dot(n,L), dia=smoothstep(-.06,.30,crudo), dif=max(dot(ns,sl),0.)*dia;
  float nube=texture2D(mapa,donde(sn)).b, sombra=texture2D(mapa,donde(normalize(sn+cl*.030))).b;
  vec3 mar=mix(vec3(.012,.026,.075),vec3(.036,.075,.20),m.r), tierra=mix(vec3(.050,.058,.046),vec3(.36,.37,.31),smoothstep(.12,.74,m.r));
  vec3 col=mix(mar,tierra,m.g)*(dif*2.25+.012)*(1.-.62*sombra*dia);
  vec3 h=normalize(L+V); col+=vec3(.60,.70,.90)*pow(max(dot(n,h),0.),30.)*(1.-m.g)*(1.-nube)*.42*dia;
  float vol=clamp((nube-sombra)*1.6+.5,.18,1.);
  col=mix(col,vec3(.74,.79,.88)*max(crudo,0.)*(.45+1.05*vol)+vec3(.004,.005,.010),nube*.80);
  float noche=1.-smoothstep(-.12,.10,crudo);
  col+=vec3(1.,.74,.42)*m.a*noche*(1.-nube*.75)*1.1;
  col+=vec3(1.,.80,.52)*pow(m.a,2.)*noche*.5;
  float nv=max(dot(n,V),0.), lim=smoothstep(-.35,.6,crudo);
  col+=(vec3(0.26,0.40,0.78)*pow(1.-nv,2.4)*1.15+vec3(0.62,0.73,1.0)*pow(1.-nv,6.)*.55)*lim;
  col+=vec3(0.28,0.38,0.62)*exp(-pow(crudo*9.-.3,2.))*.05;
  gl_FragColor=vec4(1.-exp(-col*1.4),entrada); }`;

class Elipse extends Curve { constructor(r) { super(); this.r = r; } getPoint(u, v = new Vector3()) { const a = u * Math.PI * 2; return v.set(Math.cos(a) * this.r, 0, Math.sin(a) * this.r); } }

/** Arranca la escena en el canvas. El planeta se pone donde esté el elemento [data-planeta] visible; si no hay, se asoma por una esquina.
 *  Devuelve null si el equipo no tiene WebGL. */
export function iniciarUniverso(canvas, { alListo = () => {}, alRendirse = () => {} } = {}) {
  let r;
  try { r = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power", stencil: false }); } catch { return null; }
  r.autoClear = false; r.toneMapping = NoToneMapping; r.outputColorSpace = LinearSRGBColorSpace;   // los shaders ya entregan color de pantalla
  const celular = innerWidth < 821, calmo = matchMedia("(prefers-reduced-motion: reduce)");
  let pausa = false; const quieto = () => pausa || calmo.matches;

  const plano = new Mesh(new PlaneGeometry(2, 2)); plano.frustumCulled = false;
  const escenaPlana = new Scene(); escenaPlana.add(plano); const camPlana = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const textura = (w, h, s, t) => new WebGLRenderTarget(w, h, { wrapS: s, wrapT: t, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const material = (vertexShader, fragmentShader, uniforms = {}, mas = {}) => new ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...mas });
  const mapa = celular ? textura(1024, 512, RepeatWrapping, ClampToEdgeWrapping) : textura(2048, 1024, RepeatWrapping, ClampToEdgeWrapping);
  const niebla = textura(320, 320, MirroredRepeatWrapping, MirroredRepeatWrapping);
  const mMapa = material(V_PLANO, F_MAPA, {}, { blending: NoBlending, depthTest: false }), mNiebla = material(V_PLANO, F_NIEBLA, {}, { blending: NoBlending, depthTest: false });

  const luz = { value: new Vector3(-0.74, 0.46, 0.34).normalize() }, entrada = { value: 0 }, fondo = { value: 0 }, t = { value: 0 }, par = { value: new Vector2() }, res = { value: new Vector2() }, pl = { value: new Vector3() }, bajo = { value: 0 };
  const mFondo = material(V_PLANO, F_FONDO, { niebla: { value: niebla.texture }, res, par, pl, t, entrada: fondo, bajo }, { depthTest: false, depthWrite: false, blending: NoBlending });
  const luces = { depthWrite: false, transparent: true, blending: AdditiveBlending };

  const escena = new Scene(), camara = new PerspectiveCamera(16, 1, 0.1, 200); camara.position.z = 20;
  const n = celular ? 130 : 330, datos = new Float32Array(n * 4).map((_, i) => (i % 4 === 2 ? Math.random() ** 1.6 : Math.random()));
  const gE = new BufferGeometry(); gE.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3)); gE.setAttribute("e", new BufferAttribute(datos, 4));
  const dpr = { value: 1 }, estrellas = new Points(gE, material(V_ESTRELLAS, F_ESTRELLAS, { par, t, dpr, entrada: fondo }, luces)); estrellas.frustumCulled = false; estrellas.renderOrder = -2; escena.add(estrellas);

  const sistema = new Group(); escena.add(sistema);
  const suelo = { value: new Matrix3() }, cielo = { value: new Matrix3() };
  const planeta = new Mesh(new SphereGeometry(0.985, 64, 48), material(V_PLANETA, F_NUCLEO, { mapa: { value: mapa.texture }, suelo, cielo, entrada, luz }, { transparent: true, depthWrite: true })); sistema.add(planeta);
  const nP = celular ? 4200 : 7000, pos = new Float32Array(nP * 3), az = new Float32Array(nP), oro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < nP; i++) { const y = 1 - (2 * (i + 0.5)) / nP, rr = Math.sqrt(1 - y * y), a = i * oro; pos.set([Math.cos(a) * rr, y, Math.sin(a) * rr], i * 3); az[i] = Math.random(); }
  const gP = new BufferGeometry(); gP.setAttribute("position", new BufferAttribute(pos, 3)); gP.setAttribute("azar", new BufferAttribute(az, 1));
  const tamP = { value: 3 }, puntos = new Points(gP, material(V_PUNTOS, F_PUNTOS, { mapa: { value: mapa.texture }, suelo, luzDir: luz, tam: tamP, t, entrada }, luces)); puntos.frustumCulled = false; sistema.add(puntos);
  const halo = new Mesh(new PlaneGeometry(5.2, 5.2), material(V_HALO, F_HALO, { luz, entrada }, { ...luces })); halo.position.z = -0.02; halo.renderOrder = -1; sistema.add(halo);

  // radio, inclinación, giro, velocidad, tamaño de la luna y su color
  const ORBITAS = [[1.36, 0.24, -0.40, 0.085, 0, null], [1.70, 0.17, 0.16, -0.050, 0.042, [0.45, 0.50, 0.60]], [2.16, 0.21, -0.20, 0.030, 0.066, [0.30, 0.36, 0.66]]];
  const orbitas = ORBITAS.map(([radio, inc, giro, vel, luna, tinte], i) => {
    const g = new Group(); g.rotation.set(inc, 0, giro, "ZXY"); sistema.add(g);
    const fase = { value: 0 }, eOrb = entrada;
    g.add(new Mesh(new TubeGeometry(new Elipse(radio), 220, celular ? 0.0055 : 0.0034, 4, true), material(V_ORBITA, F_ORBITA, { fase, sentido: { value: Math.sign(vel) }, entrada: eOrb }, luces)));
    const punta = new Group(); g.add(punta);
    const tam = { value: 20 }, b = new BufferGeometry(); b.setAttribute("position", new BufferAttribute(new Float32Array(3), 3));
    const brillo = new Points(b, material(V_BRILLO, F_BRILLO, { tam, entrada: eOrb }, luces)); brillo.frustumCulled = false;
    if (luna) punta.add(new Mesh(new SphereGeometry(luna, 28, 20), material(V_PLANETA, F_LUNA, { luz, entrada: eOrb, tinte: { value: new Vector3(...tinte) } }, { transparent: true }))); else punta.add(brillo);
    return { radio, vel, fase, punta, tam, inicio: [2.2, 0.55, 2.75][i] };
  });

  let calidad = 1, ancho = 0, alto = 0, reloj = 0, previo = 0, id = 0, muerto = false, parte = 0, abre = 0, muestras = 0, lentos = 0, sitio = null;
  const PARTES = 16;
  const medir = () => { ancho = innerWidth; alto = innerHeight; r.setPixelRatio(calidad); r.setSize(ancho, alto, false); dpr.value = calidad; res.value.set(ancho * calidad, alto * calidad); camara.aspect = ancho / alto; camara.updateProjectionMatrix(); };
  calidad = Math.min(devicePixelRatio || 1, celular ? 1.5 : 1.5); medir();

  function pintar(mat, destino) { plano.material = mat; r.setRenderTarget(destino); r.render(escenaPlana, camPlana); }
  function calcular() {   // por partes, para que la página responda desde el primer instante
    if (parte > PARTES) return true;
    if (!parte) pintar(mNiebla, niebla);
    else { mapa.scissorTest = true; mapa.scissor.set(0, ((parte - 1) * mapa.height) / PARTES, mapa.width, mapa.height / PARTES); pintar(mMapa, mapa); }
    if (++parte > PARTES) { mMapa.dispose(); mNiebla.dispose(); alListo(); }
    return parte > PARTES;
  }
  // El globo queda fijo en el centro del área de contenido: gira solo, pero no se mueve al bajar la página ni con el mouse.
  // En el Dashboard (que tiene [data-planeta]) se ve un poco más; en las demás páginas queda muy tenue para no estorbar la lectura.
  function destino() {
    const lado = ancho > 1000 ? 232 : ancho > 760 ? 76 : 0, w = ancho - lado, enInicio = !!document.querySelector("[data-planeta]");
    return { x: lado + w / 2, y: alto * (ancho > 760 ? 0.44 : 0.4), r: Math.min(w, alto) * (ancho > 760 ? 0.25 : 0.34), b: (enInicio ? 0.5 : 0.22) * (ancho > 760 ? 1 : 0.7) };
  }
  const eje = new Matrix3(), giro = new Matrix3();
  function rotacion(m, a) { const c = Math.cos(a), s = Math.sin(a); giro.set(c, 0, s, 0, 1, 0, -s, 0, c); const z = -0.36, q = Math.cos(z), w = Math.sin(z), x = -0.24, k = Math.cos(x), j = Math.sin(x); eje.set(q, -w, 0, w * k, q * k, -j, w * j, q * j, k); m.value.copy(giro).multiply(eje); }

  function dibujar(dt) {
    const listo = calcular(), d = destino(), paso = quieto() || !sitio ? 1 : 1 - Math.exp(-dt * 3.2);
    sitio ??= { ...d }; for (const k of ["x", "y", "r", "b"]) sitio[k] += (d[k] - sitio[k]) * paso;
    t.value = reloj; fondo.value = quieto() ? 1 : Math.min(1, reloj / 1.2);
    abre = listo ? (quieto() ? 1 : Math.min(1, abre + dt / 2.2)) : 0; entrada.value = abre * abre * (3 - 2 * abre) * sitio.b;
    bajo.value = 0;
    const x = sitio.x, y = sitio.y;
    pl.value.set(x * calidad, (alto - y) * calidad, sitio.r * calidad);
    const u = (2 * camara.position.z * Math.tan((camara.fov * Math.PI) / 360)) / alto;   // unidades 3D por píxel
    sistema.position.set((x - ancho / 2) * u, (alto / 2 - y) * u, 0); sistema.scale.setScalar(sitio.r * u * (0.93 + 0.07 * abre)); tamP.value = Math.max(1.6, sitio.r * calidad * (celular ? 0.02 : 0.016));
    rotacion(suelo, 2.1 + reloj * 0.011); rotacion(cielo, 2.1 + reloj * 0.015);
    for (const o of orbitas) { const a = o.inicio + reloj * o.vel, dos = Math.PI * 2; o.fase.value = ((a % dos) + dos) % dos; o.punta.position.set(Math.cos(a) * o.radio, 0, Math.sin(a) * o.radio); o.tam.value = (celular ? 20 : 30) * calidad; }
    sistema.visible = listo && y + sitio.r * 2.4 > 0;
    r.setRenderTarget(null); r.clear(); pintar(mFondo, null); r.render(escena, camara);
  }
  function cuadro(ahora) {
    id = 0; if (muerto || document.hidden) return;
    const pasa = ahora - previo, limite = 32;   // 30 cuadros por segundo: suficiente para un giro lento
    if (pasa >= limite - 3) {
      const dt = Math.min(0.1, pasa / 1000); previo = ahora; if (!quieto()) reloj += dt;
      if (parte > PARTES && !quieto()) { muestras++; if (pasa > 55) lentos++; if (muestras === 40) { if (lentos > 20) { if (calidad > 0.7) { calidad *= 0.72; medir(); } else { pausa = true; alRendirse(); } } muestras = lentos = 0; } }
      dibujar(dt);
    }
    if (!quieto() || parte <= PARTES) seguir();
  }
  const seguir = () => { if (!id && !muerto) id = requestAnimationFrame(cuadro); };
  const oir = [[window, "resize", () => { medir(); seguir(); }], [document, "visibilitychange", seguir], [calmo, "change", seguir],
    [canvas, "webglcontextlost", (e) => { e.preventDefault(); muerto = true; alRendirse(); canvas.style.display = "none"; }]];
  oir.forEach(([o, q, f]) => o.addEventListener(q, f, { passive: q !== "webglcontextlost" })); seguir();
  return {
    pausar(si) { pausa = si; seguir(); },
    parar() { muerto = true; cancelAnimationFrame(id); oir.forEach(([o, q, f]) => o.removeEventListener(q, f)); r.dispose(); mapa.dispose(); niebla.dispose(); },
  };
}
