// Nube de atención: una nube volumétrica en un shader pequeño, con rayos que caen según cuánta gente espera. Sin datos personales: solo recibe un número de 0 a 1.
const V = "attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }";
const F = `precision highp float;
uniform vec2 r, m; uniform float t, carga, luz, semilla, dpr;
float h(vec2 p){ vec3 a=fract(vec3(p.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
float bola(vec2 p,vec2 c,float q){ return length(p-c)/q; }
float sm(float a,float b){ float k=.32,x=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,x)-k*x*(1.-x); }
float forma(vec2 p){ float d=bola(p,vec2(0.,.08),.36); d=sm(d,bola(p,vec2(-.34,-.02),.27)); d=sm(d,bola(p,vec2(.36,-.01),.28)); d=sm(d,bola(p,vec2(-.14,.17),.25)); d=sm(d,bola(p,vec2(.17,.18),.23));
  d=sm(d,bola(p,vec2(-.62,-.08),.16)); d=sm(d,bola(p,vec2(.64,-.07),.17)); return d+smoothstep(-.10,-.30,p.y)*1.6; }
float dens(vec2 p){ vec2 q=p*3.1+vec2(t*.035,-t*.012); float w=fbm(q+vec2(fbm(q*1.3+t*.02),fbm(q*1.3+7.7))*.8); return smoothstep(.02,.62,1.18-forma(p)+(w-.5)*1.25); }
float rayo(vec2 p,float x0,float s,float alto){ float y=-.13-p.y; if(y<0.||y>alto) return 0.; float x=x0+(n(vec2(y*9.,s))-.5)*.16+(n(vec2(y*34.,s+7.))-.5)*.045; float e=1.-y/alto*.75; float d=abs(p.x-x)*r.y/dpr/1.62; return (3.2/(d+1.1)+.42*exp(-d*.05))*e*smoothstep(alto,alto*.86,y); }
// Versión barata para la sombra: sin el detalle fino, que ahí no se nota.
float sombra(vec2 p){ vec2 q=p*3.1+vec2(t*.035,-t*.012); float w=n(q)*.55+n(q*2.1+3.)*.3+n(q*4.3+6.)*.15; return smoothstep(.02,.62,1.18-forma(p)+(w-.5)*1.1); }
void main(){ vec2 p=(gl_FragCoord.xy-r*.5)/r.y; p.y-=.145; p*=max(1.62,1.9*r.y/r.x); p+=m*.03;
  float d=forma(p)>1.95?0.:dens(p); vec2 L=normalize(vec2(-.35,1.)); float s=0.; for(int i=1;i<5;i++) s+=sombra(p+L*.075*float(i));
  float claro=exp(-s*.50), borde=smoothstep(.0,.35,d)*(1.-smoothstep(.35,.95,d));
  vec3 base=mix(vec3(.060,.078,.135),vec3(.74,.83,1.),pow(claro,.72)); base+=vec3(.25,.42,.95)*borde*.10; base*=mix(1.,.70,carga);
  float x0=(h(vec2(semilla,1.))-.5)*.85, x1=(h(vec2(semilla,4.))-.5)*.95; vec2 f=p-vec2(x0,-.04);
  float dentro=exp(-dot(f,f)*13.)*luz, latido=carga*(.10+.07*sin(t*1.3))*exp(-dot(p+vec2(.1,.06),p+vec2(.1,.06))*9.);
  vec3 cl=mix(vec3(.48,.66,1.),vec3(.90,.95,1.),luz);
  base+=cl*(dentro*1.5+latido)*(.35+.9*fbm(p*6.+semilla));
  float a=d*.97; vec3 c=base*a;
  float b=rayo(p,x0,semilla,.66)*luz; b+=rayo(p,x0+.02,semilla+3.,.26)*luz*.45; b+=step(.75,carga)*rayo(p,x1,semilla+9.,.5)*luz*.55;
  c+=cl*b*(1.-d*.85); a=clamp(a+b*(1.-d)*.8,0.,1.);
  vec2 v=abs(gl_FragCoord.xy/r-.5)*2.; float marco=smoothstep(1.,.86,v.x)*smoothstep(1.,.93,v.y); gl_FragColor=vec4(c,a)*marco; }`;

export interface Tormenta { golpe(): void; parar(): void }
/** Devuelve null si el equipo no tiene WebGL. Con `quieta` se dibuja un solo cuadro. */
export function iniciarTormenta(lienzo: HTMLCanvasElement, carga: number, quieta: boolean, alPerder?: () => void): Tormenta | null {
  const g = lienzo.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!g) return null;
  const pieza = (tipo: number, src: string) => { const s = g.createShader(tipo)!; g.shaderSource(s, src); g.compileShader(s); return s; };
  const pr = g.createProgram()!; g.attachShader(pr, pieza(g.VERTEX_SHADER, V)); g.attachShader(pr, pieza(g.FRAGMENT_SHADER, F)); g.linkProgram(pr);
  if (!g.getProgramParameter(pr, g.LINK_STATUS)) return null;
  g.useProgram(pr); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const lp = g.getAttribLocation(pr, "p"); g.enableVertexAttribArray(lp); g.vertexAttribPointer(lp, 2, g.FLOAT, false, 0, 0);
  const u = Object.fromEntries(["r", "m", "t", "carga", "luz", "semilla", "dpr"].map((k) => [k, g.getUniformLocation(pr, k)]));
  let raf = 0, previo = 0, visible = true, semilla = 2, caida = -9, proximo = 1.2, mx = 0, my = 0, x = 0, y = 0;
  const inicio = performance.now(), dpr = Math.min(devicePixelRatio || 1, 1.5);
  const medir = () => { lienzo.width = Math.round(lienzo.clientWidth * dpr); lienzo.height = Math.round(lienzo.clientHeight * dpr); };
  const pintar = (t: number, luz: number) => {
    g.viewport(0, 0, lienzo.width, lienzo.height); g.uniform2f(u.r!, lienzo.width, lienzo.height); g.uniform2f(u.m!, x, y); g.uniform1f(u.t!, t); g.uniform1f(u.carga!, carga);
    g.uniform1f(u.luz!, luz); g.uniform1f(u.semilla!, semilla); g.uniform1f(u.dpr!, dpr); g.drawArrays(g.TRIANGLES, 0, 3);
  };
  const cuadro = (ahora: number) => {
    raf = visible ? requestAnimationFrame(cuadro) : 0;
    if (ahora - previo < 30) return;   // ~30 cuadros por segundo: suave y liviano
    previo = ahora; const t = (ahora - inicio) / 1000;
    if (carga > 0 && t > proximo) { semilla = 1 + Math.floor(Math.random() * 900); caida = t; proximo = t + 2.4 + (1 - carga) * 5 + Math.random() * 3; }
    // Un solo destello que se apaga: nunca parpadea seguido.
    const e = t - caida; x += (mx - x) * .06; y += (my - y) * .06; pintar(t, e < 0 ? 0 : Math.min(1, e / .05) * Math.exp(-Math.max(0, e - .16) * 2.6));
  };
  const mover = (ev: PointerEvent) => { const b = lienzo.getBoundingClientRect(); mx = (ev.clientX - b.left) / b.width - .5; my = .5 - (ev.clientY - b.top) / b.height; };
  const ver = () => { const v = enPantalla && !document.hidden; if (v === visible && raf) return; visible = v; if (v && !raf) raf = requestAnimationFrame(cuadro); };
  let enPantalla = true;
  const io = new IntersectionObserver(([e]) => { enPantalla = e!.isIntersecting; ver(); }), ro = new ResizeObserver(() => { medir(); if (quieta) pintar(4, carga > 0 ? .75 : 0); });
  medir(); ro.observe(lienzo);
  const perdida = () => { visible = false; cancelAnimationFrame(raf); alPerder?.(); };
  lienzo.addEventListener("webglcontextlost", perdida);
  if (!quieta) { raf = requestAnimationFrame(cuadro); io.observe(lienzo); document.addEventListener("visibilitychange", ver); lienzo.addEventListener("pointermove", mover); }
  return {
    golpe: () => { if (!quieta) { semilla = 1 + Math.floor(Math.random() * 900); caida = (performance.now() - inicio) / 1000; proximo = caida + 4; } },
    parar: () => { visible = false; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); document.removeEventListener("visibilitychange", ver); lienzo.removeEventListener("pointermove", mover); lienzo.removeEventListener("webglcontextlost", perdida); },
  };
}
