import { WAVES_GLSL, NUM_WAVES } from '../../core/waves.js';
import { FOG_GLSL } from '../../core/env.js';
import { TILES } from './textures.js';
import { NEAR_SIZE, FAR_R0, FAR_R1 } from './wakes.js';
const F = (x) => x.toFixed(6);
export const OCEAN_VS = /* glsl */`
${WAVES_GLSL}
uniform vec4 uGrid;   // origin x,z, snapped azimuth, column step
uniform vec4 uGrid2;  // rMin, view half width, columns/2, number of rows
uniform vec2 uCasAmp; uniform sampler2D tCas0;
varying vec2 vP; varying vec3 vW; varying float vH;
// rows: 86% log-spaced to 6 km, the rest to beyond the horizon
float rowR(float t){ float a=max(uGrid2.x,.06); return t<.86?a*pow(6000./a,t/.86):6000.*pow(30.,(t-.86)/.14); }
void main(){
  float t=position.y, r=rowR(t), dr=rowR(min(1.,t+1./uGrid2.w))-r;
  float widen=min(3.14159/(uGrid.w*uGrid2.z), 1.+(4.+uWaveHs*2.)/(r*min(uGrid2.y,1.57)));    // cover the horizontal wave displacement near the eye
  float th=uGrid.z+position.x*uGrid.w*widen;
  vec2 p=uGrid.xy+vec2(sin(th),-cos(th))*r;
  float cell=max(dr,r*uGrid.w*widen); vec3 d, n; float j;
  skWaves(p, r<30.?0.:cell*2.2, d, n, j);
  d.y+=textureLod(tCas0,p/${F(TILES[0])},max(0.,log2(cell/${F(TILES[0] / 256)})-.5)).a*uCasAmp.x*smoothstep(500.,150.,r);
  vP=p; vec3 w=vec3(p.x+d.x,d.y,p.y+d.z); if(r>6000.) w.y*=smoothstep(12000.,6000.,r);
  vW=w; vH=d.y; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); gl_Position.z=min(gl_Position.z,gl_Position.w*.999999);
}`;
export const OCEAN_FS = /* glsl */`
#define MAXF 4
#define MAXS 3
#define SWEEP_F 14.
#define SWEEP_O 4.
${WAVES_GLSL}
${FOG_GLSL}
uniform float uTime, uRain; uniform vec3 uFlarePos, uFlareColor;
uniform sampler2D tCas0, tCas1, tCas2, tFoam, tNear, tFar;
uniform vec3 uMss; uniform vec4 uLag[${NUM_WAVES}]; uniform vec4 uCap; // threshold, sigma of J, amount, streaks
uniform vec2 uNearC, uWind; uniform vec4 uFarO;
uniform vec4 uFireP[MAXF]; uniform float uFireN;                       // xyz, intensity
uniform vec4 uSpotP[MAXS]; uniform vec3 uSpotD[MAXS]; uniform float uSpotN;
uniform float uGale; /* 0..1: storm sea */ uniform vec2 uMove; uniform sampler2D tRefl; uniform mat4 uReflM; uniform float uReflOn;
varying vec2 vP; varying vec3 vW; varying float vH;
float sq(float x){ return x*x; }
// Shutter blur: widen the pixel footprint (gx, gy) by the camera travel m of one frame. The result is the pair of axes of the combined ellipse.
void sweep(vec2 dx, vec2 dy, vec2 m, out vec2 gx, out vec2 gy){
  float a=sq(dx.x)+sq(dy.x)+sq(m.x), b=dx.x*dx.y+dy.x*dy.y+m.x*m.y, c=sq(dx.y)+sq(dy.y)+sq(m.y), h=.5*(a+c), r=sqrt(sq(.5*(a-c))+b*b);
  vec2 e=abs(b)>1e-9?vec2(b,h+r-a):(a>=c?vec2(1.,0.):vec2(0.,1.)); e/=max(length(e),1e-9); gx=e*sqrt(h+r); gy=vec2(-e.y,e.x)*sqrt(max(h-r,1e-10)); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }

vec3 soft(vec3 e, float c){ return e/(1.+max(e.r,max(e.g,e.b))/c); }   // a reflection never gets brighter than its lamp, and rolls off without a hard edge
// Gaussian-slope sun/lamp BRDF after Bruneton et al. 2010 (Ross et al. 2005): v2 = two-axis slope variance, sl = resolved mean slope, ce = effective visible cosine
float glint(vec3 V, vec3 L, vec2 sl, float v2, float ce){
  vec3 H=normalize(V+L); if(H.y<.02) return 0.;
  vec2 d=-H.xz/H.y-sl; float f=.02+.98*pow(1.-clamp(dot(H,V),0.,1.),5.);
  return f*exp(-min(dot(d,d)/v2,60.))/(3.14159*v2*4.*sq(H.y)*sq(H.y)*ce);
}
vec2 rain(vec2 p, float px){ vec2 s=vec2(0.); for(int l=0;l<2;l++){ vec2 q=p*(l==0?2.1:3.4)+float(l)*7.3, c=floor(q); float h=h21(c), t=fract(uTime*(1.1+h)+h*9.); vec2 o=fract(q)-.5-(vec2(h21(c+3.),h21(c+floor(uTime*(1.1+h)+h*9.)))-.5)*.4; float r=length(o);
  s+=o/max(r,.02)*sin((r-t*.45)*42.)*exp(-sq((r-t*.45)*11.))*(1.-t)*smoothstep(.5,.4,r); } return s*.5*smoothstep(.25,.05,px); }
// coverage -> foam opacity: thin lace where coverage is low, thick bubbles where it is high, plain coverage once a pixel holds many bubbles
float foamPat(vec2 p, vec2 dx, vec2 dy, float cov, float px, float dense){
  if(cov<.004) return 0.;                                       // foam is sparse: skip the fetches (explicit gradients keep the branch legal)
  vec4 a=textureGrad(tFoam,p*.155,dx*.155,dy*.155), b=textureGrad(tFoam,p.yx*vec2(.047,-.047)+.31,dx.yx*vec2(.047,-.047),dy.yx*vec2(.047,-.047)), e=textureGrad(tFoam,p*.61+.17,dx*.61,dy*.61); float t=mix(a.r*.55+b.r*.45,a.g*.45+b.r*.35+e.r*.2,dense);
  float far=smoothstep(.02,1.2,px), w=mix(.16,.5,far); cov=clamp(cov,0.,1.); t=mix(t+(e.g-.5)*.22,.5,smoothstep(.3,3.,px)*.8);
  float f=smoothstep(1.-cov*1.15-w,1.-cov*1.15+w,t); return f*mix(.55+.45*f,1.,far)*smoothstep(0.,.05,cov);
}
void main(){
  vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; vec2 dx=dFdx(vP), dy=dFdy(vP); float px=min(length(dx),length(dy)), pxl=max(length(dx),length(dy));
  // ---- resolved slope, crest jacobian now and 1.6 s / 4 s ago (left-over foam), and the variance lost to pixel filtering
  vec2 nn=vec2(0.); float ny=1., v2=.0011, jl=0.; vec3 xx=vec3(1.), zz=vec3(1.), xz=vec3(0.);
  for(int i=0;i<${NUM_WAVES};i++){ vec4 A=uWaveA[i], B=uWaveB[i], G=uLag[i]; vec2 k=A.xy*A.z; float e=(sq(dot(k,dx))+sq(dot(k,dy)))*.10; if(e>4.){ v2+=sq(A.z*A.w)*.5; continue; } float f=exp(-e);
    float ph=dot(k,vP)-B.x*uWaveTime+B.y, s=sin(ph), c=cos(ph), ka=A.z*A.w; v2+=ka*ka*.5*(1.-f*f); ka*=f;
    nn+=A.xy*ka*c; ny-=B.z*ka*s; if(uCap.z<=0.) continue; vec3 S=B.z*ka*vec3(s,s*G.x+c*G.y,s*G.z+c*G.w); xx-=S*A.x*A.x; zz-=S*A.y*A.y; xz-=S*A.x*A.y; }
  vec2 sl=nn/max(ny,.25); vec3 J=xx*zz-xz*xz;
  // ---- wake maps
  vec2 nq=(vW.xz-uNearC)/${F(NEAR_SIZE)}; float wn=smoothstep(.5,.44,max(abs(nq.x),abs(nq.y))); vec4 fm=vec4(0.);
  if(wn>0.) fm=texture2D(tNear,nq+.5)*wn;
  if(wn<1.){ vec2 d=vW.xz-uFarO.xy; float a=atan(d.x,-d.y)-uFarO.z; a-=6.2831853*floor(a/6.2831853+.5); vec2 q=vec2(a/uFarO.w,log(max(length(d),1.)/${F(FAR_R0)})/${F(Math.log(FAR_R1 / FAR_R0))});
    if(abs(q.x)<1.&&q.y<1.&&q.y>0.) fm+=textureLod(tFar,vec2(q.x*.5+.5,q.y),0.)*(1.-wn); }
  vec3 col0=vec3(0.); float slick=clamp(fm.g,0.,1.), wake=1.-exp(-max(fm.r,0.)*1.2);   // never a solid sheet: even thick foam keeps its holes
  // ---- small waves, modulated by drifting gusts
  vec2 wp=vP-uWind*uTime*2.; float gust=texture2D(tFoam,wp*.0011).b*.65+texture2D(tFoam,wp*.0043+.4).a*.35; gust=clamp((gust-.5)*3.2,-1.,1.);
  vec3 am=sqrt(uMss)*(1.+gust*vec3(.15,.35,.55))*(1.-slick*vec3(.35,.55,.6));
  vec2 gx, gy, ox, oy, hx, hy; sweep(dx,dy,uMove*6.,gx,gy); sweep(dx,dy,uMove*SWEEP_F,hx,hy); sweep(dx,dy,uMove*SWEEP_O,ox,oy);   // the small ripples (c1, c2) pass the eye fastest: a longer blur, their slope goes to the roughness instead
  vec4 c0=textureGrad(tCas0,vP/${F(TILES[0])},gx/${F(TILES[0])},gy/${F(TILES[0])}), c0b=textureGrad(tCas0,vP.yx*vec2(1.,-1.)/${F(TILES[0] * 2.73)}+.37,gx.yx*vec2(1.,-1.)/${F(TILES[0] * 2.73)},gy.yx*vec2(1.,-1.)/${F(TILES[0] * 2.73)}), c1=textureGrad(tCas1,vP/${F(TILES[1])},hx/${F(TILES[1])},hy/${F(TILES[1])}), c2=textureGrad(tCas2,vP/${F(TILES[2])},hx/${F(TILES[2])},hy/${F(TILES[2])});
  c0b.xy=vec2(-c0b.y,c0b.x);
  sl+=c0.xy*am.x*.85+c0b.xy*am.x*.52+c1.xy*am.y+fm.ba; vec2 slm=sl+c2.xy*am.z*.25; sl+=c2.xy*am.z*.5; v2+=sq(am.z)*.6;   // half of the finest ripples counts as roughness: resolved one by one they sparkle. slm: calmer slope for glints and mirror images
  v2+=max(c0.z-dot(c0.xy,c0.xy),0.)*sq(am.x*.85)+max(c0b.z-dot(c0b.xy,c0b.xy),0.)*sq(am.x*.52)+max(c1.z-dot(c1.xy,c1.xy),0.)*sq(am.y)+max(c2.z-dot(c2.xy,c2.xy),0.)*sq(am.z);
  if(uRain>0.){ sl+=rain(vP,px)*uRain*(1.-.5*uGale); v2+=.01*uRain; }
  vec3 N=normalize(vec3(-sl.x,1.,-sl.y)); vec3 kc=uKeyColor*smoothstep(-.02,.06,uKeyDir.y); vec3 col;

  if(!gl_FrontFacing){ // ---------------- the surface seen from below: Snell window and total internal reflection
    vec3 I=-V, T=refract(I,-N,1.333); vec3 mur=mix(uWaterDeep,uWaterScatter,.75); float c=clamp(dot(I,N),0.,1.);
    float inwin=smoothstep(.0,.12,dot(T,T)>0.?T.y:0.); float fr=.02+.98*pow(1.-clamp(dot(T,N),0.,1.),5.);
    vec3 thr=skSky(normalize(vec3(T.x,max(T.y,.02),T.z)))*1.05+kc*(8.*pow(max(dot(T,uKeyDir),0.),180.)+.35*pow(max(dot(T,uKeyDir),0.),12.));
    vec3 tir=mur*(.8+.9*smoothstep(-.2,.5,sl.x*uKeyDir.x+sl.y*uKeyDir.z)); col=mix(tir,thr*vec3(.75,.95,1.),inwin*(1.-fr)*step(.0001,dot(T,T)));
    float f=foamPat(vP,dx,dy,wake,px,.6); col=mix(col,(uZenith+uHorizon)*.25+kc*.06,f*.7); col+=skBoomLit(vW,-N)*(.04+.3*fr); gl_FragColor=vec4(skFog(col,vW),1.); return; }

  // ---- visible-slope statistics: at grazing angles only the wave faces turned to the eye are seen (this darkens and roughens the far sea correctly)
  float sg=sqrt(v2*.5), vh=max(length(V.xz),1e-3); vec2 vd=V.xz/vh; float mu=V.y/vh-dot(sl,vd), t=clamp(mu/sg,-40.,40.);
  float tilt=sg*(.5*(sqrt(t*t+4.)-t)+.25*exp(-t*t*.5)); vec2 st=sl-vd*tilt; vec3 Nt=normalize(vec3(-st.x,1.,-st.y));
  float ce=max(sg*vh*.5*(sqrt(t*t+.64)+t),.004);
  float cv=clamp(dot(V,N),0.,1.); float fr=.02+.98*pow(1.-cv,5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5));                      // mean Fresnel (Bruneton et al., as written in GodotOceanWaves by 2Retr0, MIT)
  vec3 R=reflect(-V,Nt); R.y=abs(R.y); R=normalize(R+vec3(0.,.012,0.));
  vec3 refl=skSky(R);
  if(uAurora>0.) { // soft curtains, only a hint: brighter towards the north sky
    float az=atan(R.x,-R.z); refl+=uAurora*uGlow*(.5+.5*sin(az*7.+uTime*.05+sin(az*3.-uTime*.03)*2.))*smoothstep(.0,.35,R.y)*smoothstep(1.,.45,R.y)*smoothstep(-.4,.7,-R.z)*.9; }
  if(uReflOn>.5){ // planar mirror of ships: project along the perturbed ray, smear vertically by the unresolved slopes
    float D=12.+dist*.22; vec3 acc=vec3(0.); float aw=0.; float ds=min(sg*1.1,.12);
    for(int i=0;i<7;i++){ float o=(float(i)-3.)*.7; vec2 s=(slm*min(1.,30./dist+.25))+vd*o*ds*.55-vd*max(-mu,0.); vec3 r=reflect(-V,normalize(vec3(-s.x,1.,-s.y))); r.y=max(r.y,.002);
      vec4 q=uReflM*vec4(vec3(vW.x,0.,vW.z)+r*D,1.); vec2 u=q.xy/q.w; if(q.w<=0.||u.x<0.||u.x>1.||u.y<0.||u.y>1.) continue;
      vec4 h=textureLod(tRefl,u,1.5); acc+=h.rgb; aw+=h.a; }
    if(aw>0.) refl=mix(refl,min(acc/aw,vec3(30.)),min(aw/7.,1.)); }
  // ---- water body
  float crest=clamp(vH/max(uWaveHs,.3)+.35,0.,1.5); float back=pow(clamp(dot(uKeyDir,-V)*.5+.5,0.,1.),4.);
  float face=clamp(.5-.5*dot(sl,vd)*2.,0.,1.);
  vec3 body=mix(uWaterDeep,uWaterScatter,.16+.20*crest*face+.10*(1.-cv));
  body+=uWaterScatter*vec3(.9,1.15,.85)*(.55*crest*back*sq(clamp(length(sl)*1.9,0.,1.))*2.2);                                // light through thin crests
  body+=uWaterScatter*slick*vec3(.8,1.05,1.)*.5;                                                                      // aerated wake water
  vec3 fl=uFlash*vec3(.5,.55,.7); body+=(uWaterScatter+.01)*fl*.8;
  vec3 spec=min(kc*mix(1.,.6,uNight)*glint(V,uKeyDir,slm,v2+sq(am.z)*.15,ce),vec3(45.));
  // ---- foam
  // breaking crests: jacobian under a threshold, softened by unresolved variance (after Dupuy & Bruneton 2012, whitecaps)
  float cap=0.; if(uCap.z>0.){ float zs=uCap.x-(gust*.45+(texture2D(tFoam,vP*.013+uTime*.0012).b-.5)*2.6)*uCap.y; vec3 xj=(zs-vec3(0.,.12,.34)*uCap.y-J)/uCap.y; float un=clamp(v2/(uCap.y*uCap.y*.5+.001),0.,1.);
  vec3 cj=smoothstep(vec3(-.35-un),vec3(.75+un*1.5),xj); cap=max(cj.x,max(cj.y*.62,cj.z*.36))*uCap.z; }
  float fS=0.; if(uCap.w>0.){ vec2 wl=vec2(dot(vP,uWind),dot(vP,vec2(-uWind.y,uWind.x)))/max(length(uWind),.01); // wind streaks
    fS=foamPat(vP*.7,dx*.7,dy*.7,smoothstep(.60-.13*uGale,.85-.13*uGale,textureLod(tFoam,wl*vec2(.0035,.028),1.).b*.6+textureLod(tFoam,wl*vec2(.011,.07),1.).a*.4)*uCap.w*(.35+.30*uGale),px,0.)*(.5+.3*uGale); }
  float fA=foamPat(vP,ox,oy,cap,px,smoothstep(.3,.9,cap)), fB=foamPat(vW.xz-vec2(vW.x-vP.x,vW.z-vP.y)*.7,ox,oy,wake,px,smoothstep(.35,1.1,wake)); float foam=clamp(max(max(fA,fB),fS),0.,1.);
  vec3 Nf=normalize(vec3(-sl.x*.8,1.,-sl.y*.8)); vec3 amb=uZenith*.62+uHorizon*.42+fl*.9; vec3 lit=amb+kc*(max(dot(Nf,uKeyDir),0.)*.70+.10)/3.14159;
  if(uNight<.4&&fm.g>.5) lit+=kc*smoothstep(.5,.95,fm.g)*(1.-smoothstep(.12,.4,uKeyDir.y))*.3;   // a low sun shines through the bubbles of a fresh trail or wake; without this it is grey on grey at sunset
  if(uNight>.4&&fm.g>1.6) col0=min(fm.g-1.6,1.)*uNight*vec3(.0022,.0085,.0066)*(.35+1.3*sq(textureGrad(tFoam,vP*.23+uTime*.01,ox*.23,oy*.23).b*1.35));   // the fresh trail of a torpedo: tiny animals in the water glow
  // ---- local lights: star shell, burning ships, searchlights
  vec3 ls=vec3(0.), ld=vec3(0.); float cap2=mix(5.,1.7,uNight);
  if(dot(uFlareColor,uFlareColor)>0.){ vec3 L=uFlarePos-vW; float d=length(L); L/=d; vec3 E=uFlareColor/(1.+d*d/30000.); float hi=smoothstep(40.,140.,uFlarePos.y), g=glint(V,L,slm,v2+.0015,ce); g*=mix(1.,g/(g+.9),hi); ls+=soft(E*g,cap2); ld+=E*max(L.y,0.)/3.14159*mix(1.,.30,hi); }   // star shell: only the wave faces that mirror it light up, the sea between them stays dark
  if(uBoltCol.g>0.){ vec3 E=uBoltCol*5.; ls+=soft(E*glint(V,uBoltDir,sl,v2+.009,ce),.32); ld+=E*(max(dot(Nf,uBoltDir),0.)*.9+.10)/3.14159; }   // lightning: a broad path of light on the sea and bright foam
  for(int i=0;i<MAXF;i++){ if(float(i)>=uFireN) break; vec3 L=uFireP[i].xyz-vW; float d=length(L); L/=d; vec3 E=vec3(1.,.40,.11)*uFireP[i].w/(1.+sq(d/45.)); ls+=soft(E*glint(V,L,slm,v2+.004,ce),cap2); ld+=E*(max(L.y,0.)+.05)/3.14159; }
  for(int i=0;i<MAXS;i++){ if(float(i)>=uSpotN) break; vec3 L=uSpotP[i].xyz-vW; float d=length(L); L/=d; float c=dot(-L,uSpotD[i]); float sp=smoothstep(.99905,.99965,c)+.05*smoothstep(.985,1.,c); if(sp<=0.) continue; vec3 E=vec3(.95,1.,1.05)*uSpotP[i].w*sp/(1.+sq(d/500.)); ls+=E*min(glint(V,L,sl,v2+.002,ce),20.); ld+=E*(max(L.y,0.)+.04)/3.14159; }
  body+=(uWaterScatter*1.2+vec3(.002,.005,.006))*min(ld,vec3(4.))*3.;
  col=mix(body,refl,fr)+spec+ls;
  if(foam>.003){ float fg=textureGrad(tFoam,vP*.43,ox*.43,oy*.43).g*.6+textureGrad(tFoam,vP*1.31,ox*1.31,oy*1.31).r*.4, sh=mix(.62+.42*fg,.83,smoothstep(.05,.6,px)); col=mix(col,(lit+ld)*.82*sh,foam*.93); }
  gl_FragColor=vec4(max(skFog(col+col0,vW),0.),1.);
}`;
// Murk behind everything while the lens is under water, plus god rays (additive) in front.
export const UNDER_VS = `varying vec3 vD; void main(){ vec4 q=inverse(projectionMatrix)*vec4(position.xy,1.,1.); vD=(inverse(viewMatrix)*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,Z_,1.); }`;
export const MURK_FS = `${FOG_GLSL} varying vec3 vD; void main(){ vec3 d=normalize(vD); gl_FragColor=vec4(skMurk(d)+skBoomRay(d,1e4),1.); }`;
// Two looks: the old quick rays when the lens is washed over, and for the outside camera (uUnderFog.w > 0) shafts that stand still in the world, marched along the view ray.
export const RAYS_FS = `${FOG_GLSL} uniform float uTime; uniform sampler2D tFoam; varying vec3 vD;
float beam(vec2 p){ float a=texture2D(tFoam,p*.0127+vec2(uTime*.0011,-uTime*.0007)).b, b=texture2D(tFoam,p.yx*vec2(.0331,-.0331)+vec2(-uTime*.0019,uTime*.0012)).b; return smoothstep(.42,.86,a*.62+b*.44); }
void main(){ vec3 d=normalize(vD), L=normalize(vec3(uKeyDir.x*.75,max(uKeyDir.y,.35),uKeyDir.z*.75));
  if(uUnderFog.w>0.){ L=normalize(vec3(uKeyDir.x*.5,max(uKeyDir.y,.75),uKeyDir.z*.5)); vec2 k=L.xz/L.y; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), s=0., t=2.;
    for(int i=0;i<14;i++){ float dt=1.6+t*.17, q=t+dt*j; vec3 P=cameraPosition+d*q; if(P.y<0.) s+=beam(P.xz-k*P.y)*exp(P.y*.030-q*.021)*dt; t+=dt; }
    float ph=.35+.65*pow(max(dot(d,L),0.),3.)+.25*pow(max(dot(d,-L),0.),2.);
    vec3 c=(uWaterScatter*1.35+uKeyColor*vec3(.0022,.0062,.0066)); gl_FragColor=vec4(c*s*.12*ph,1.); return; }
  vec3 a=normalize(cross(L,vec3(.31,.0,.95))), b=cross(L,a);
  float c=dot(d,L); vec2 q=normalize(vec2(dot(d,a),dot(d,b))+1e-4); float s=texture2D(tFoam,q*.22+vec2(uTime*.006,0.)).b*.6+texture2D(tFoam,q*.5-vec2(0.,uTime*.011)).a*.4;
  float r=smoothstep(.45,.75,s)*smoothstep(-.3,.9,c)*smoothstep(1.,.93,abs(c)*.98)*smoothstep(-.5,.5,d.y);
  vec3 k=(uWaterScatter*1.6+uKeyColor*vec3(.004,.010,.011)); gl_FragColor=vec4(k*(r*.9+.7*pow(max(c,0.),10.)),1.); }`;
