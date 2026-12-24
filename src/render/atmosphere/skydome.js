import * as THREE from 'three';
import { SKY_GLSL } from '../../core/skyglsl.js';
import { CLOUD_MAP_GLSL } from './clouds.js';
// Full-screen sky: gradient (skSky) + sun disc + moon + milky way + aurora + clouds from the panorama.
// Aurora after "Auroras" by nimitz 2017 (@stormoid), shadertoy.com/view/XtGGRt (licence: see docs/credits/atmosphere.json). Change: his triNoise2d "footprint" is rendered once
// per frame into a texture, so the march through the curtains costs one fetch per step instead of five noise iterations.
const AURORA_R = 3.4;
const FOOT_FS = /* glsl */`precision highp float; uniform float uT; uniform vec2 uRes;
mat2 mm2(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
const mat2 m2=mat2(.95534,.29552,-.29552,.95534);
float tri(float x){return clamp(abs(fract(x)-.5),.01,.49);}
vec2 tri2(vec2 p){return vec2(tri(p.x)+tri(p.y),tri(p.y+tri(p.x)));}
float triNoise2d(vec2 p,float t){ float z=1.8,z2=2.5,rz=0.; p*=mm2(p.x*.06); vec2 bp=p; mat2 r=mm2(t);
  for(int i=0;i<5;i++){ vec2 dg=tri2(bp*1.85)*.75; dg*=r; p-=dg/z2; bp*=1.3; z2*=.45; z*=.42; p*=1.21+(rz-1.)*.02; rz+=tri(p.x+tri(p.y))*z; p*=-m2; }
  return clamp(1./pow(rz*29.,1.3),0.,.55); }
void main(){ vec2 p=(gl_FragCoord.xy/uRes*2.-1.)*${AURORA_R.toFixed(1)}; float v=triNoise2d(p,uT*.035)*1.8;
  float l=length(p); v*=smoothstep(${AURORA_R.toFixed(1)},${(AURORA_R - 0.3).toFixed(1)},l); gl_FragColor=vec4(v,0.,0.,1.); }`;

const makeFS = (ctx) => /* glsl */`precision highp sampler3D;
varying vec3 vD;
${SKY_GLSL}
uniform float uTime,uCamUnder,uRain,uFogDensity; uniform vec3 uWaterDeep,uWaterScatter,uFlareColor,uFlarePos;
uniform sampler2D uCloudA,uCloudB,uFoot; uniform sampler3D uCloudNoise; uniform float uCloudMix,uCloudH,uCloudScale,uCloudPx;
uniform vec2 uCloudShiftA,uCloudShiftB; uniform float uDisc,uEnvMap,uMoonPhase,uShafts,uCloudFar; uniform vec3 uCloudKey,uCloudAmb,uCloudLight,uSunDisc,uPole; uniform vec4 uCloudGlow;
${CLOUD_MAP_GLSL}
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec4 cmap(sampler2D t,vec2 hit,vec2 shift,vec2 j){ hit-=shift; float r=length(hit); // back to the direction the baked cloud had
  float el=atan(uCloudH-r*r/(2.*SK_RP),r); return texture2D(t,vec2(atan(hit.x,-hit.y)/6.2831853,skVOfEl(el))+j); }
vec4 clouds(vec3 d,vec2 j){ vec2 hit=d.xz*skShell(d.y,uCloudH); vec4 b=cmap(uCloudB,hit,uCloudShiftB,j); if(uCloudMix<.999) b=mix(cmap(uCloudA,hit,uCloudShiftA,j),b,uCloudMix); return b; }
float hg(float m,float g){ float k=1.+g*g-2.*g*m; return (1.-g*g)/(k*sqrt(k)); }
vec3 aurora(vec3 d,float j){
  vec3 col=vec3(0.),av=vec3(0.); const float N=${ctx.quality==='high'?'30.':'18.'}; const float S=50./N;
  for(float k=0.;k<N;k++){ float i=(k+j)*S; float pt=(.8+pow(i,1.4)*.002)/(d.y*2.+.4); vec2 p=pt*d.zx;
    float n=texture2D(uFoot,p/${(AURORA_R * 2).toFixed(1)}+.5).r;
    vec3 c=(sin(1.-vec3(2.15,-.5,1.2)+i*.043)*.5+.5)*n; av=mix(av,c,.62); col+=av*exp2(-i*.065-2.5)*smoothstep(0.,5.,i); }
  // strongest toward the north, breathing slowly, fading into the haze at the horizon
  float az=atan(d.x,-d.z); float w=.35+.65*smoothstep(-.75,.75,-d.z+.25*sin(az*3.+uTime*.02));
  w*=.72+.28*sin(az*2.3-uTime*.045+1.)*sin(uTime*.031+az);
  return col*S*w*smoothstep(0.,.16,d.y)*1.8;
}
vec3 moonDisc(vec3 d,float px,out float cover){
  const float R=.0075; // ~1.6x the real size, reads better at a wide field of view
  vec3 u=normalize(cross(vec3(0.,1.,0.),uMoonDir)), v=cross(uMoonDir,u); vec2 q=vec2(dot(d,u),dot(d,v))/R; float r2=dot(q,q); float aa=max(px/R,.01);
  cover=dot(d,uMoonDir)>0.?smoothstep(1.+aa,1.-aa,sqrt(r2)):0.; if(cover<=0.) return vec3(0.);
  vec3 n=vec3(q,sqrt(max(0.,1.-r2)));
  vec3 L=normalize(vec3(sin(uMoonPhase),.12,cos(uMoonPhase)));
  float ma=texture(uCloudNoise,n*.16+vec3(.31,.12,.4)).a*.65+texture(uCloudNoise,n*.37+.2).a*.35; float cr=texture(uCloudNoise,n*.5+.6).b;
  float alb=mix(.42,1.,smoothstep(.43,.58,ma+.1*(q.y-.2)))*(.84+.3*cr); float ray=length(q-vec2(-.12,-.68)); alb+=.25*exp(-ray*9.);
  return vec3(1.,.96,.88)*alb*smoothstep(-.03,.25,dot(n,L));
}
void main(){
  vec3 d=normalize(vD); float px=length(fwidth(d));
  if(uCamUnder>.5&&uEnvMap<.5){ gl_FragColor=vec4(mix(uWaterDeep,uWaterScatter,clamp(.45+d.y*.7,0.,1.)),1.); return; }
  float y=d.y; vec3 s=normalize(vec3(d.x,max(d.y,.015),d.z));   // same clamp as skFog(): sea and sky meet on the same colour
  vec3 col=skSky(s); d=normalize(vec3(d.x,max(d.y,1e-4),d.z));
  if(uEnvMap>.5&&y<0.){ gl_FragColor=vec4(mix(col*.35,uWaterDeep+uWaterScatter*.5+col*.06,smoothstep(0.,-.35,y)),1.); return; }
  float mk=dot(d,uKeyDir), rise=smoothstep(.0,.02,y);
  // --- milky way
  if(uNight>.6&&uEnvMap<.5){ float g=dot(d,uPole); float band=exp(-g*g*26.); if(band>.02){
    float n=texture(uCloudNoise,d*.62).a, n2=texture(uCloudNoise,d*1.7+.3).a, dust=smoothstep(.38,.62,texture(uCloudNoise,d*1.05+.55).a+.28*exp(-g*g*240.)-.08);
    col+=vec3(.0062,.0068,.0085)*band*(.35+1.5*n*n2)*(1.-.75*dust)*smoothstep(.02,.4,y)*uNight*(uAurora>.5?1.:.3); } }
  // --- clouds
  vec4 c=vec4(0.); vec2 j=vec2(0.);
  if(y>0.){
    float el=asin(d.y);
    if(px<uCloudPx*1.5){ // zoomed in: the panorama gets soft, break its interpolated edges up with cloud-space noise
      vec2 hit=d.xz*skShell(d.y,uCloudH); vec3 q=vec3(atan(d.x,-d.z),el,0.)/6.2831853; q.x-=dot(uCloudShiftB,vec2(-hit.y,hit.x))/dot(hit,hit)/6.2831853;
      vec4 a=texture(uCloudNoise,q*vec3(36.,46.,1.)+vec3(0.,0.,.31)), b=texture(uCloudNoise,q*vec3(130.,160.,1.)+vec3(0.,0.,.67)); float k=smoothstep(uCloudPx*1.5,uCloudPx*.4,px);
      j=(vec2(a.g,a.b)*.6+vec2(b.b,b.g)*.4-.42)*vec2(7.*uCloudPx/6.2831853,8./896.)*k; c=clouds(d,j);
      float e=(a.g*.55+b.g*.45-.5)*k; c.a=clamp(c.a+e*1.5*c.a*(1.-c.a),0.,1.); c.r=clamp(c.r*(1.+e*.35),0.,1.);
    } else c=clouds(d,j);
  }
  float dist=skShell(d.y,uCloudH);
  float vis=exp(-dist/uCloudFar)*smoothstep(.004,.03,y);        // clouds dissolve into the haze
  float A=c.a*vis, ci=c.b*exp(-skShell(d.y,9000.)/(uCloudFar*3.5))*smoothstep(.01,.08,y);
  float hole=1.-c.a*smoothstep(0.,.02,y);
  // --- aurora (behind the clouds)
  if(uAurora>.01&&hole>.02){ vec3 a=aurora(d,uEnvMap>.5?.5:ign(gl_FragCoord.xy)); a=a*a*2.4+a*.16; col=col*(1.-min(.5,a.g*.6))+a*uAurora*uCloudGlow.w; }
  // --- moon and sun
  float mm=dot(d,uMoonDir), T=pow(hole,2.);
  if(uMoonDir.y>-.02&&uNight>.3){
    float halo=max(mm,0.); vec3 mk3=uKeyColor*2.5; col+=mk3*(.0035*hg(halo,.985)*.02+.02*pow(halo,900.)+.0035*pow(halo,60.))*mix(1.,T,.75);
    float ring=acos(clamp(mm,-1.,1.)); float co=ci*.6+A*hole*2.; col+=mk3*co*(vec3(.9,.95,1.)*exp(-ring*ring*900.)*.22+vec3(.45,.3,.16)*exp(-pow((ring-.05)*70.,2.))*.07);
    if(uDisc>.5&&mm>.99){ float cv; vec3 m=moonDisc(d,px,cv); float ex=exp(-.05/(max(uMoonDir.y,0.)+.05)); col=mix(col,m*m*mix(.75,4.5,smoothstep(.02,.16,px/.0075))*uNight*mix(vec3(1.,.72,.42),vec3(1.),ex)+col*.4,cv*T*T); }
  }
  if(uSunDir.y>-.02){ float ms=dot(d,uSunDir), h=max(ms,0.); col+=uSunDisc*(.0022*pow(h,350.)+.003*pow(h,3000.)+.02*pow(h,24000.))*mix(1.,T,.85);
    if(uDisc>.5&&ms>.9999){ float R=.0075; float r=sqrt(max(0.,2.-2.*ms))/R; float aa=max(px/R,.01); float mu=sqrt(max(0.,1.-min(r*r,1.)));
      col+=uSunDisc*(.35+.65*mu)*smoothstep(1.+aa,1.-aa,r)*smoothstep(-.001,.004,y)*pow(hole,1.5)*mix(vec3(1.,.42,.2),vec3(1.),smoothstep(-.005,.12,y)); } }
  // --- cloud colour
  float cl=dot(d,uCloudLight); float ph=.62*min(hg(cl,.62),5.5)*.42*mix(1.,.45,c.a*uNight)+.3*hg(cl,-.2)+.16;
  float side=mix(1.,smoothstep(-.6,.95,cl),uCloudGlow.x);          // twilight: only the clouds near the sun are lit
  vec3 hz=skSky(normalize(vec3(d.x,.05,d.z))), up=skSky(vec3(0.,1.,0.));
  vec3 amb=mix(hz,up,.45)*uCloudAmb;
  vec3 lit=uCloudKey*c.r*c.r*side;
  float edge=(1.-c.a)*c.a*4.*smoothstep(.8,1.,cl);          // silver lining
  vec3 cc=amb*(.35+.9*c.g)+lit*(ph*.32+edge*uCloudGlow.y)+uFlash*vec3(.9,.95,1.1)*c.g*1.6;
  if(uBoltCol.g>0.){ // the flash stands inside the cloud: the cloud near it glows from within, thin parts more than thick ones
    vec2 bh=d.xz*dist-(uBoltPos.xz-cameraPosition.xz); float r2=dot(bh,bh); float pn=texture(uCloudNoise,vec3(bh/2300.,.31)).r*.6+texture(uCloudNoise,vec3(bh/620.,.7)).g*.4; cc+=uBoltCol*(1.7/(1.+r2/3.4e6)+3.4*exp(-r2/9.e5)+.12)*(.22+1.5*smoothstep(.34,.72,pn))*mix(1.2,.5,c.a*c.r)*(.45+.75*c.g); }
  if(uAurora>.01) cc+=vec3(.012,.05,.03)*uAurora*c.g*(.4+.6*smoothstep(.6,-.8,d.z));
  if(uFlareColor.r>0.){ float fm=max(dot(d,normalize(uFlarePos-cameraPosition)),0.), f2=fm*fm, f8=f2*f2*f2*f2; vec3 fc=min(uFlareColor,vec3(1.,.93,.8))*smoothstep(15.,120.,uFlarePos.y); col+=fc*(.035*f8+.12*pow(fm,90.)); cc+=fc*c.g*(.02+.16*f8); }
  vec3 cic=amb*.8+uCloudKey*side*(.10+.30*min(hg(cl,.7),6.)*.3);
  col=mix(col,cic,ci*.62); 
  col=mix(col,mix(col,cc,.35+.65*vis),A);
  // --- crepuscular rays: how much of the arc toward the light is clear
  if(uShafts>.01&&uEnvMap<.5&&cl>.55&&y>0.){ float o=0., jj=ign(gl_FragCoord.xy+17.); for(int i=0;i<8;i++){ vec3 q=normalize(mix(d,uCloudLight,(float(i)+jj)/8.)); if(q.y>.005) o+=1.-clouds(q,vec2(0.)).a; }
    o/=8.; col+=uCloudKey*uShafts*o*o*smoothstep(.55,1.,cl)*exp(-max(y,0.)*3.)*.06; }
  col=mix(col,hz*.85,uRain*.42*(1.-smoothstep(.0,.9,y)*.4));
  col+=(ign(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.004*col;          // break gradient banding
  gl_FragColor=vec4(max(col,0.),1.);
}`;
export function createSkyDome(ctx, clouds) {
  const { env, renderer } = ctx, RES = ctx.quality === 'low' ? 512 : 1024;
  const foot = new THREE.WebGLRenderTarget(RES, RES, { depthBuffer: false, format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const own = {
    uFoot: { value: foot.texture }, uDisc: { value: 1 }, uEnvMap: { value: 0 }, uMoonPhase: { value: 0.3 }, uShafts: { value: 0 }, uCloudFar: { value: 50000 },
    uCloudKey: { value: new THREE.Vector3() }, uCloudAmb: { value: new THREE.Vector3(1, 1, 1) }, uCloudLight: { value: new THREE.Vector3(0, 1, 0) }, uCloudGlow: { value: new THREE.Vector4(0, 1, 0, 0.12) },
    uSunDisc: { value: new THREE.Vector3() }, uPole: { value: new THREE.Vector3(0, 1, 0) },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { ...env.uniforms, ...clouds.uniforms, ...own },
    vertexShader: 'varying vec3 vD; void main(){ vec2 p=position.xy; vD=transpose(mat3(viewMatrix))*vec3((p.x+projectionMatrix[2][0])/projectionMatrix[0][0],(p.y+projectionMatrix[2][1])/projectionMatrix[1][1],-1.); gl_Position=vec4(p,.9999,1.); }',
    fragmentShader: makeFS(ctx),
  });
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(tri, mat); mesh.frustumCulled = false; mesh.renderOrder = -1000; mesh.name = 'sky';
  const fScene = new THREE.Scene(), fCam = new THREE.Camera(), fu = { uT: { value: 0 }, uRes: { value: new THREE.Vector2(RES, RES) } };
  const fMat = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FOOT_FS, uniforms: fu, depthTest: false, depthWrite: false });
  const fMesh = new THREE.Mesh(tri, fMat); fMesh.frustumCulled = false; fScene.add(fMesh);
  return { mesh, uniforms: own,
    renderAurora(t) { if (env.uniforms.uAurora.value < 0.01) return; fu.uT.value = t; const rt = renderer.getRenderTarget(), sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(foot); renderer.render(fScene, fCam); renderer.setRenderTarget(rt); renderer.shadowMap.autoUpdate = sh; },
    dispose() { foot.dispose(); mat.dispose(); fMat.dispose(); tri.dispose(); } };
}
