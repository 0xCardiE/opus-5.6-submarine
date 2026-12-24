// Ship surface shading: one patched MeshStandardMaterial for every painted / wooden / rusty part of a ship, and an anti-aliased line material for
// rigging, rails and thin masts. All detail is procedural in ship space and fades to its average when it gets smaller than a pixel.
import * as THREE from 'three';
import { applyEnv, FOG_GLSL } from '../core/env.js';
import { WAVES_GLSL } from '../core/waves.js';

const SHARED_VERT = /* glsl */`
uniform vec4 uTur[9];   // pivot x, z, sin, cos of the training angle (index 0 = identity)
uniform vec4 uPrtA[12], uPrtB[12]; // parts that come down: foot xyz, angle / axis x, axis z, height scale, drop. The index is mount + 16 * part
vec3 skRot(vec3 d, vec3 a, float an){ float c=cos(an), s=sin(an); return d*c+cross(a,d)*s+a*dot(a,d)*(1.-c); }
vec3 skTurP(vec3 p, float i){ int q=int((i+.5)/16.), m=int(i+.5)-16*q;
  if(m>0){ vec4 t=uTur[m]; vec2 d=p.xz-t.xy; p=vec3(t.x+d.x*t.w-d.y*t.z, p.y, t.y+d.x*t.z+d.y*t.w); }
  if(q>0){ vec4 A=uPrtA[q], B=uPrtB[q]; if(A.w!=0.||B.z<.999){ vec3 d=p-A.xyz; float cr=1.-B.z; if(B.x!=0.) d.xz+=cr*vec2(sin(d.y*1.9+d.z*1.3),sin(d.x*1.7+d.y*2.3))*.55; d.y*=B.z*(1.+cr*.5*sin(d.x*.9+d.z*.7)); p=A.xyz+skRot(d,vec3(B.x,0.,B.y),A.w); p.y-=B.w; } }
  return p; }
vec3 skTurN(vec3 n, float i){ int q=int((i+.5)/16.), m=int(i+.5)-16*q; if(m>0){ vec4 t=uTur[m]; n=vec3(n.x*t.w-n.z*t.z, n.y, n.x*t.z+n.z*t.w); } if(q>0&&uPrtA[q].w!=0.) n=skRot(n,vec3(uPrtB[q].x,0.,uPrtB[q].y),uPrtA[q].w); return n; }
float skBurnt(float i){ int q=int((i+.5)/16.); return q>0?clamp(abs(uPrtA[q].w)*.45+(1.-uPrtB[q].z)*1.1,0.,1.):0.; }
`;
const CUT_GLSL = /* glsl */`
uniform vec3 uCut;      // x: 0 whole, +1 keep the bow half, -1 keep the stern half; y: break position z; z: seed
float skTear(vec2 p){ return sin(p.y*.9+uCut.z)*1.3+sin(p.y*2.3+p.x*1.1+uCut.z*2.)*.8+sin(p.x*1.7-p.y*.6)*.9+sin(p.y*6.+p.x*4.)*.25; }
void skCut(vec3 o){ if(uCut.x!=0. && (o.z-uCut.y+skTear(o.xy))*uCut.x>0.) discard; }
`;
const FRAG_HEAD = CUT_GLSL + /* glsl */`
varying vec3 vO, vON; varying vec4 vMat; varying vec4 vCol; varying float vSea;
uniform vec4 uCamo;      // style, seed, ship length, deck height
uniform vec3 uCamoA, uCamoB, uBoot;
uniform vec4 uWear;      // rust, salt, lights, embers(fire)
uniform vec4 uDmg[8];    // x, y, z, radius
uniform vec4 uBurn[5];   // x, y, z of a seat of fire, soot 0..1
uniform vec4 uSec[2];     // light in eight sections from bow to stern, 1 = on
uniform float uNumDmg, uLens, uFlagN, uShipT;
uniform vec4 uHawse;     // y, z, |x|, strength
uniform vec3 uShipFlC, uShipFlP;
uniform mat3 normalMatrix;
float hs1(float n){ return fract(sin(n*127.1)*43758.5453); }
float hs2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(hs2(i),hs2(i+vec2(1,0)),f.x),mix(hs2(i+vec2(0,1)),hs2(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return vn(p)*.5+vn(p*2.03+7.1)*.28+vn(p*4.1+3.7)*.22; }
// fbm octave fade: fw = size of a pixel in noise units
float fbA(vec2 p,float fw){ return mix(.5,vn(p),smoothstep(1.,.35,fw))*.5+mix(.5,vn(p*2.03+7.1),smoothstep(.5,.17,fw))*.28+mix(.5,vn(p*4.1+3.7),smoothstep(.25,.08,fw))*.22; }
// periodic line of width w every "period" metres; never thinner than a pixel, faded to its average coverage. After Ben Golus, "Pristine Grid" (CC0)
float ln(float x,float period,float w,float fw){ float d=fw/period, W=w/period, dw=clamp(W,d,.5), aa=max(d*1.5,1e-5); float g=abs(fract(x/period+.5)-.5)*2.; float l=smoothstep(dw+aa,dw-aa,g)*clamp(W/dw,0.,1.); return mix(l,W,clamp(d*2.-1.,0.,1.)); }
float edge(float d,float fw){ return clamp(.5-d/max(fw,1e-4),0.,1.); }          // d signed distance (m), 1 inside
float disc(vec2 p,float r,float fw){ float a=min(1.,3.14*r*r/max(fw*fw,1e-6)); return edge(length(p)-max(r,fw*.55),fw)*mix(1.,a,step(r,fw*.55)); }
float rectS(vec2 p,vec2 b,float fw){ vec2 e=clamp((b-abs(p))/max(fw,1e-4)+.5,0.,1.); vec2 cov=min(vec2(1.),2.*b/max(fw,1e-4)); return e.x*e.y*mix(cov.x*cov.y,1.,step(fw,min(b.x,b.y)*2.)); }
// firelight on the inside of the hull, and embers on scorched plates
vec3 glow(vec2 q,float k){ float n=fb(q*.28+vec2(uShipT*.11,-uShipT*.3)), m=fb(q*1.9+vec2(0.,-uShipT*.6)); float g=n*n*(.35+1.3*m*m); return uWear.w*k*(vec3(.55,.105,.012)*g+vec3(1.3,.42,.06)*smoothstep(.30,.60,g)); }
float secLit(float z){ float s=clamp((z/uCamo.z+.5)*8.,0.,7.99); vec4 v=s<4.?uSec[0]:uSec[1]; int i=int(mod(s,4.)); return i==0?v.x:i==1?v.y:i==2?v.z:v.w; }
vec3 embers(vec2 q,float near){ float n=fb(q*3.1), m=fb(q*.9+vec2(uShipT*.05,-uShipT*.12)); float g=smoothstep(.52,.80,n)*smoothstep(.35,.7,m)*near; return uWear.w*(vec3(.50,.07,.008)*g+vec3(1.6,.5,.07)*g*g*g)*(.75+.5*vn(vec2(uShipT*2.3,q.x*.4))); }
struct Surf { vec3 col; float rough, metal, ao; vec3 emi, dn; };
vec3 camo(vec3 base,vec3 o,float fw){
  float st=uCamo.x, L=uCamo.z; vec2 p=vec2(o.z,o.y); float s=uCamo.y+(o.x>0.?3.7:0.);
  if(st<.5) return base;
  if(st<1.5){ // disruptive panels (Western Approaches / Admiralty type)
    vec2 q=vec2(p.x+p.y*(.6+.5*sin(floor(p.x/L*5.+s))),p.y); float n=vn(vec2(q.x/(L*.13)+s*5.,q.y/16.+s)), m=vn(vec2((p.x-p.y*1.1)/(L*.16)+s*9.,q.y/20.+s*2.));
    float a=fwidth(n)+.004,b=fwidth(m)+.004; vec3 c=mix(base,uCamoA,smoothstep(.55-a,.55+a,n)); return mix(c,uCamoB,smoothstep(.66-b,.66+b,m)); }
  if(st<2.5){ // Italian splinter: long saw teeth
    float t=abs(fract(p.x/(L*.31)+s*.37)-.5)*2., e=(t*22.-3.)-p.y; float c1=edge(e,fw*2.); float t2=abs(fract(p.x/(L*.31)+.33+s*.37)-.5)*2.; float c2=edge((t2*30.-15.)-p.y,fw*2.); return mix(mix(base,uCamoA,c1),uCamoB,c2*(1.-c1)); }
  // graded: dark hull, pale upperworks
  return mix(base,uCamoA,edge(uCamo.w-p.y,fw));
}
Surf shipSurf(vec3 o,vec3 n,bool front){
  Surf s; vec3 fo=fwidth(o); float id=floor(vMat.x+.5), v=vMat.y, h=vMat.z, st=floor(vMat.w+.5); vec3 an=abs(n);
  s.col=vCol.rgb; s.rough=.62; s.metal=0.; s.ao=1.; s.emi=vec3(0.); s.dn=vec3(0.);
  bool horiz=an.y>.75; vec2 q=horiz?o.xz:(an.x>an.z?o.zy:o.xy); vec2 fq=horiz?fo.xz:(an.x>an.z?fo.zy:fo.xy); float fw=max(fq.x,fq.y);
  if(st>8.5&&!front) discard;
  bool shell = id<.5||id==1.||id==4.||id==3.||id==2.||id==9.||id==12.;
  if(!front && (id<1.5||id==3.||id==10.||id==2.||id==9.)) { // looking at the inside of the hull
    float rib=ln(q.x,1.6,.16,fq.x)+ln(q.y,2.4,.2,fq.y); s.col=vec3(.030,.024,.020)*(.5+fb(q*.6))*(1.+rib*.8); s.rough=.9; s.ao=.25;
    s.emi=glow(q,1.); return s; }
  if(id==10.){ float rib=ln(q.x,2.2,.16,fq.x)+ln(q.y,2.4,.2,fq.y); s.col=vec3(.026,.021,.018)*(.5+fb(q*.7))*(1.+rib); s.rough=.9; s.ao=.3; s.emi=glow(q,1.3); return s; }
  if(id==5.){ s.col*=.6+.5*vn(q*3.); s.rough=.95; s.ao=.5; return s; }
  if(id==7.){ s.col=vec3(.25); s.rough=.08; s.emi=vec3(.9,.95,1.)*uLens*(n.z<-.5||true?1.:0.); return s; }
  if(id==8.){ s.metal=.85; s.rough=.38; s.col*=.7+.5*fb(q*2.); return s; }
  if(id==11.){ vec2 f=vec2(v,h); // v 0..1 from hoist, h 0..1 up
    if(uFlagN<.5){ vec3 r=vec3(.42,.015,.02); vec2 c=vec2(v*2.,(h-.5)*2.); vec3 u=vec3(.01,.02,.12); vec2 g=vec2(c.x-.5,c.y-.5)*vec2(1.,1.); float dg=min(abs(g.x-g.y),abs(g.x+g.y)); u=mix(u,vec3(.6),step(dg,.14)); u=mix(u,vec3(.6),step(min(abs(g.x),abs(g.y)),.15)); u=mix(u,r,step(min(abs(g.x),abs(g.y)),.09)); s.col=c.x<1.&&c.y>0.?u:r; }
    else if(uFlagN<1.5) s.col=mix(vec3(.6,.58,.54),vec3(.5,.02,.02),step(length((f-.5)*vec2(1.5,1.)),.3));
    else if(uFlagN<2.5) s.col=v<.333?vec3(.02,.2,.06):v<.667?vec3(.6,.58,.54):vec3(.45,.02,.03);
    else { s.col=mix(vec3(.6),vec3(.42,.02,.03),step(.5,fract(h*6.5))); if(v<.4&&h>.46) s.col=vec3(.02,.03,.12); }
    s.rough=.9; return s; }
  float mac=fbA(q*.13+uCamo.y,fw*.13), mic=fbA(q*1.7,fw*1.7), rust=0., seams=0.;
  vec3 rustC=mix(vec3(.060,.019,.008),vec3(.17,.052,.015),mic*mic*1.6);
  if(id==2.||id==9.){ // planking along the ship
    float pw=id==9.?.17:.22, id2=floor(o.x/pw), fade=smoothstep(pw*1.2,pw*.35,fo.x); float run=o.z+hs1(id2)*9.; float bid=floor(run/6.5);
    float tone=mix(.5,hs2(vec2(id2,bid)),fade); float grain=mix(.5,vn(vec2(o.x*60.,o.z*2.5)),smoothstep(.02,.006,fo.x));
    s.col*=(.72+.5*tone)*(.85+.3*grain)*(.75+.5*mac); s.col*=1.-.62*ln(o.x,pw,.022,fo.x)-.35*ln(run,6.5,.03,fo.z)*fade;
    s.col=mix(s.col,s.col*vec3(.55,.52,.5),smoothstep(.5,.75,fbA(o.xz*.45,fw*.45))*.45); s.rough=.86-.25*smoothstep(.55,.8,mac);
    if(id==9.){ // carrier flight deck markings
      float z=o.z,x=o.x; s.col*=1.-.4*ln(z,7.8,.10,fo.z);
      float w=0.; float in1=step(-112.,z)*step(z,112.); vec3 pc=vec3(.42,.41,.38);
      w=max(w,rectS(vec2(mod(z,6.)-3.,x),vec2(2.,.17),fw)*in1); w=max(w,rectS(vec2(z,abs(x)-7.4),vec2(96.,.15),fw)*.9);
      for(int i=0;i<5;i++){ float zz=-96.+float(i)*4.; w=max(w,0.); }
      float lift=0.; lift=max(lift,1.-smoothstep(.06,.06+fw*1.5,abs(max(abs(x)-6.5,abs(z+72.)-8.)))); lift=max(lift,1.-smoothstep(.06,.06+fw*1.5,abs(max(abs(x)-6.5,abs(z-10.)-6.)))); lift=max(lift,1.-smoothstep(.06,.06+fw*1.5,abs(max(abs(x)-6.5,abs(z-68.)-6.))));
      s.col=mix(s.col,s.col*.25,lift*min(1.,.14/fw)); 
      float wearP=smoothstep(.72,.4,mic*.6+mac*.5); s.col=mix(s.col,pc,w*wearP*.85);
      float zr=z-106.; if(zr>0.&&zr<13.&&abs(x)>6.){ float b=step(.5,fract(zr/4.33)); s.col=mix(s.col,mix(pc,vec3(.32,.025,.02),b),.8*wearP); }
      // tyre and oil marks
      s.col*=1.-.4*smoothstep(4.5,0.,abs(x))*smoothstep(0.,60.,z)*fbA(vec2(x*3.,z*.12),fw*3.);
    }
    rust=smoothstep(.68,.9,mic*.5+mac*.6)*.25*uWear.x;
  } else if(id==12.){ s.col*=(.75+.5*mac)*(.9+.2*mic); s.col=mix(s.col,vec3(.20,.13,.05),ln(o.z,1.8,.05,fo.z)*.6); s.rough=.55; rust=smoothstep(.62,.85,mic*.45+mac*.6)*.4*uWear.x; }
  else if(id==6.){ s.col*=.8+.35*fbA(q*2.5,fw*2.5); s.col*=1.-.25*ln(q.x,1.1,.05,fq.x); s.rough=.92; }
  else { // steel
    if(id<.5||id==1.) s.col=camo(s.col,o,fw);
    float py=2.1, px=id<.5?7.4:3.4, row=floor(q.y/py), sh=hs1(row+3.)*px; float cell=hs2(vec2(floor((q.x+sh)/px),row));
    float sy=ln(q.y,py,.035,fq.y), sx=ln(q.x+sh,px,.035,fq.x); seams=max(sx,sy); float pf=smoothstep(4.,1.2,fw);
    s.col*=1.+(cell-.5)*.16*pf; s.col*=.80+.40*mac; s.col*=.92+.16*mic;
    if(id<2.||id==3.){ s.col*=1.-.34*seams; 
      float rv=ln(q.y+.07,py,.03,fq.y)*ln(q.x,.16,.06,fq.x); s.col*=1.+.25*rv*smoothstep(.06,.02,fw); }
    // plating pressed in between the frames
    if(!horiz&&id<1.5){ float fr=smoothstep(.45,.12,fw); vec3 al=an.x>an.z?vec3(0,0,1):vec3(1,0,0); s.dn+=al*(sin(q.x*8.4)*.020*fr+(vn(q*vec2(.55,.8))-.5)*.10*smoothstep(1.2,.4,fw)); s.dn.y+=(vn(q*vec2(.5,.9)+31.)-.5)*.09*smoothstep(1.2,.4,fw); }
    s.rough=.50+.22*mic+.12*(cell-.5);
    if(!horiz){ // vertical streaks: water carries rust down from seams, scuppers and fittings
      float d=id<.5?v:max(0.,h-v);
      float sw=id<.5?3.1:1.7; float ci=floor(o.z/sw+(an.x>an.z?0.:o.x/sw)); float along=an.x>an.z?o.z:o.x+o.z; ci=floor(along/sw);
      float r1=hs1(ci+uCamo.y*13.+(o.x>0.?51.:0.)), r2=hs1(ci*1.7+9.), r3=hs1(ci*2.3+4.); float cx=(fract(along/sw)-.25-.5*r2)*sw+(vn(vec2(o.y*.8,ci))-.5)*.22;
      float start=id<.5?.9+floor(r3*3.)*1.5:r3*1.2, len=mix(1.2,id<.5?6.5:2.6,r1*r2), wd=mix(.06,.26,r3)*(1.+.8*clamp((d-start)/len,0.,1.));
      float fall=step(start,d)*exp(-max(d-start,0.)/len*2.2); float body=smoothstep(wd+fw,max(wd*.2-fw,0.),abs(cx))*min(1.,wd*2./max(fw,1e-3));
      float streak=body*fall*step(1.-uWear.x*.85,r1)*(.55+.6*mic);
      float fine=smoothstep(.50,.85,mix(.45,vn(vec2(along*4.5,o.y*.22+ci*0.)),smoothstep(.3,.08,fw)))*smoothstep(.45,.75,mac+.12);
      rust=max(rust,streak); rust=max(rust,fine*.55*uWear.x);
      if(id<.5){ float hz=abs(o.z-uHawse.y-(vn(vec2(o.y,2.))-.5)*.4), hy=uHawse.x-o.y; if(hy>0.) rust=max(rust,uHawse.w*smoothstep(.9+hy*.10,.1,hz)*exp(-hy*.16)*(.55+.7*mic)); }
      rust=max(rust,seams*smoothstep(.55,.75,mac*.7+mic*.4)*uWear.x*.9);
      s.ao*=id==1.?mix(.62,1.,smoothstep(0.,1.4,v)):1.;
      s.col*=1.-.22*smoothstep(.45,.8,mix(.4,vn(vec2(along*2.2,o.y*.16+7.)),smoothstep(.6,.15,fw)))*(1.-.3*uWear.x); // soot and dirt
    } else rust=max(rust,smoothstep(.62,.86,mic*.5+mac*.62)*.65*uWear.x);
    rust=max(rust,smoothstep(.70,.88,mic*.62+mac*.5)*uWear.x*(.35+.8*mic));
    if(id==4.) rust*=.5;
  }
  if(id==1.){ // openings in the superstructure
    float al=an.x>an.z?o.z:o.x; float fa=an.x>an.z?fo.z:fo.x, f2=max(fa,fo.y); float win=0.,lit=0.,frame=0.;
    if(!horiz&&h>1.5){
    if(st==1.||st==5.){ float ps=st==1.?1.9:7.5; float fl=floor(v/2.5); vec2 c=vec2((fract(al/ps)-.5)*ps,fract(v/2.5)*2.5-1.55); float k=hs2(vec2(floor(al/ps),fl+3.)); float on=step(.28,k)*step(fl*2.5+2.1,h);
      if(st==5.){ on=1.; win=rectS(c,vec2(1.1,.75),f2); } else { win=disc(c,.17,f2)*on; frame=(disc(c,.25,f2)-disc(c,.17,f2))*on*.5; lit=step(.72,hs1(k*91.)); if(k<.16&&fl<.5){ vec2 dc=vec2(c.x,v-1.05); win=0.; frame=0.; float dd=rectS(dc,vec2(.36,.95),f2)-rectS(dc,vec2(.31,.90),f2); s.col*=1.-.55*dd; } } }
    else if(st==2.){ float vv=v-h+1.15; win=rectS(vec2((fract(al/.85)-.5)*.85,vv),vec2(.34,.36),f2); frame=0.; lit=.05; }
    else if(st==3.){ float vv=mod(v,2.7)-1.55; win=rectS(vec2((fract(al/2.9)-.5)*2.9,vv),vec2(1.22,.62),f2)*step(floor(v/2.7)*2.7+2.4,h); lit=step(.8,hs2(vec2(floor(al/2.9),floor(v/2.7)))); }
    else if(st==4.){ float k=hs1(floor(al/9.)); win=rectS(vec2((fract(al/9.)-.5)*9.,v-1.6),vec2(1.0+k*1.9,1.15),f2)*step(.42,k); frame=disc(vec2((fract(al/2.4)-.5)*2.4,v-h+1.3),.17,f2); s.col*=1.-.8*frame; frame=0.; s.col*=1.-.3*ln(al,3.,.18,fa); } }
    s.col=mix(s.col,s.col*1.25,frame); s.col=mix(s.col,vec3(.010,.012,.014),win); s.rough=mix(s.rough,st>=3.?.9:.1,win); rust*=1.-win; s.ao*=1.-.5*win*step(2.5,st);
    s.emi+=win*lit*vec3(1.,.55,.2)*uWear.z*secLit(o.z)*.16;
  }
  if(id<.5&&!horiz){ // hull portholes: st = number of rows below the deck edge
    float f2=max(fo.z,fo.y); for(int i=0;i<3;i++){ if(float(i)>=st) break; float yy=v-1.9-float(i)*2.45; float ps=2.3; float k=hs2(vec2(floor(o.z/ps),float(i)+7.)); float on=step(.3,k)*step(1.6,o.y); vec2 c=vec2((fract(o.z/ps)-.5)*ps,yy); float w=disc(c,.17,f2)*on; s.col=mix(s.col,vec3(.012),w); s.rough=mix(s.rough,.12,w); s.col*=1.+.35*(disc(c,.26,f2)*on-w); s.emi+=w*step(.8,hs1(k*57.))*vec3(1.,.55,.2)*uWear.z*secLit(o.z)*.16; }
    // antifouling, boot topping, slime and salt
    float wob=(mic-.5)*.10*smoothstep(.4,.1,fw); float af=edge(o.y+.45+wob,fo.y), bt=edge(o.y-.62+wob,fo.y);
    float slime=fbA(vec2(o.z*.7,o.y*2.),fw*2.);
    s.col=mix(s.col,uBoot*(.7+.6*mac),bt); s.col=mix(s.col,mix(vec3(.13,.028,.018),vec3(.085,.055,.030),slime)*(.65+.7*mac),af);
    s.col=mix(s.col,vec3(.03,.045,.018),smoothstep(-1.3,.2,o.y)*smoothstep(.8,.1,o.y)*smoothstep(.45,.75,slime)*.7);
    rust*=1.-af*.6; float salt=smoothstep(.5,.8,mix(.45,vn(vec2(o.z*2.7,o.y*.35)),smoothstep(.5,.12,fw))*.7+mac*.4)*smoothstep(3.4,.8,o.y)*smoothstep(.3,.9,o.y); s.col=mix(s.col,vec3(.36,.37,.36),salt*uWear.y*.26);
  }
  if(shell){ float rr=clamp(rust,0.,1.); s.col*=mix(vec3(1.),vec3(.50,.31,.19),smoothstep(0.,.45,rr)); s.col=mix(s.col,rustC,smoothstep(.15,.9,rr)*.9); s.rough=mix(s.rough,.92,rr); }
  // torpedo and shell damage: scorch, bent bare edges, embers
  if(uNumDmg>.5){ float ember=0.; for(int i=0;i<8;i++){ if(float(i)>=uNumDmg) break; vec4 D=uDmg[i]; vec3 e=o-D.xyz; float r=length(e*vec3(.8,1.,.9)); if(r>D.w*5.) continue;
      float a=atan(e.y,e.z); float jag=(vn(vec2(a*2.6+float(i)*7.,2.))-.5)*.9+(vn(vec2(a*8.,float(i)))-.5)*.4; float R=D.w*(1.+jag*.7);
      float hole=R-r; if(hole>0.) discard; float k=-hole/D.w; float ns=fb(q*.9/max(D.w*.25,.4));
      float sc=smoothstep(3.6,.2,k+ns*1.1)*.94; s.col=mix(s.col,vec3(.010,.009,.008),sc); s.rough=mix(s.rough,.95,sc);
      float rim=smoothstep(.22,.0,k)*(.4+.6*vn(vec2(a*20.,r*6.))); s.col=mix(s.col,vec3(.20,.17,.15),rim*.7); s.metal=max(s.metal,rim*.5); s.dn+=normalize(e+1e-4)*(smoothstep(.9,.0,k)*.7); 
      ember=max(ember,exp(-k*2.6)); }
    s.emi+=embers(q,ember*1.4); }
  for(int i=0;i<5;i++){ vec4 F=uBurn[i]; if(F.w<.01) continue; vec3 e=o-F.xyz; float up=max(0.,e.y); float r=length(vec2(e.z/(1.+up*.05),min(0.,e.y)*1.6))+abs(e.x)*.35; float so=F.w*smoothstep(11.,1.5,r+(mic-.5)*9.+(mac-.5)*8.)*smoothstep(26.,4.,up); // soot and blistered paint round a fire
    s.col=mix(s.col,vec3(.012,.0105,.0095),so*.93); s.rough=mix(s.rough,.95,so); if(uWear.w>.01) s.emi+=embers(q,so*so*.55); }
  s.col*=mix(1.,.34+.3*mic,vCol.a);
  if(uCut.x!=0.){ float dc=abs(o.z-uCut.y+skTear(o.xy)); float sc=smoothstep(9.,.5,dc+4.*mic); s.col=mix(s.col,vec3(.012,.010,.009),sc*.92); s.col=mix(s.col,vec3(.2,.16,.13),smoothstep(.25,.0,dc)*.6); s.emi+=embers(q,exp(-dc*.7)*1.3); }
  if(id<9.5){ // wet band that follows the sea, thin foam where the water touches the plates
    float ab=vSea>-900.?vSkW.y-vSea:99.; float wet=smoothstep(1.5+1.6*mic,.15,ab+(mac-.5)*1.2);
    s.col*=mix(1.,.42,wet); s.rough=mix(s.rough,.13,wet*.9);
    if(id<.5){ float fo2=smoothstep(.34,.0,ab-.04+(fb(q*3.7+vec2(uShipT*.25,0.))-.5)*.7)*step(-.4,ab); s.col=mix(s.col,vec3(.55,.6,.62),fo2*.5*smoothstep(.3,.75,fb(q*1.1-vec2(uShipT*.1,0.)))); }
  }
  return s;
}
`;
const V4 = (n) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0)); // the default w of a Vector4 is 1, and here w is an angle or a strength
/** per-ship uniform block */
export function shipUniforms() {
  return { uTur: { value: V4(9).map((v) => v.set(0, 0, 0, 1)) }, uCut: { value: new THREE.Vector3(0, 0, 1) }, uCamo: { value: new THREE.Vector4(0, 1, 100, 6) }, uCamoA: { value: new THREE.Vector3(0.3, 0.3, 0.3) }, uCamoB: { value: new THREE.Vector3(0.1, 0.1, 0.1) },
    uBoot: { value: new THREE.Vector3(0.012, 0.012, 0.013) }, uWear: { value: new THREE.Vector4(0.4, 0.5, 0, 0) }, uSec: { value: V4(2).map((v) => v.set(1, 1, 1, 1)) }, uDmg: { value: V4(8) }, uBurn: { value: V4(5) }, uPrtA: { value: V4(12) }, uPrtB: { value: V4(12).map((v) => v.set(0, 1, 1, 0)) }, uNumDmg: { value: 0 }, uLens: { value: 0 }, uFlagN: { value: 0 }, uHawse: { value: new THREE.Vector4(4, -40, 3, 0.6) } };
}
const VERT_HEAD = SHARED_VERT + WAVES_GLSL + 'uniform vec4 uDmg[8]; uniform float uNumDmg; attribute vec4 aCol, aMat; varying vec3 vO, vON; varying vec4 vMat, vCol; varying float vSea;\n';
/** half: 1 or -1 gives the material its own uCut so that both halves of a broken ship can be drawn */
export function makeShipMaterial(env, waves, U, over = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, envMapIntensity: 1 });
  applyEnv(m, env, { key: 'ship1', uniforms: { ...waves.uniforms, uShipT: env.uniforms.uTime, uShipFlC: env.uniforms.uFlareColor, uShipFlP: env.uniforms.uFlarePos, ...U, ...over }, vertexHead: VERT_HEAD, fragmentHead: FRAG_HEAD, onShader(sh) {
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=skTurN(normal,aCol.w); vON=objectNormal;')
      .replace('#include <begin_vertex>', /* glsl */`vO=position; vec3 transformed=skTurP(position,aCol.w);
        if(uNumDmg>.5&&(aMat.x<.5||aMat.x==3.)) for(int i=0;i<8;i++){ if(float(i)>=uNumDmg) break; vec4 D=uDmg[i]; vec3 e=position-D.xyz; float k=dot(e,e)/(D.w*D.w); if(k>7.) continue; float f=exp(-k*.55)*D.w; // plates pressed in and creased round a hole
          float cr=sin(position.z*2.3+position.y*1.7+D.z); if(aMat.x<.5) transformed.x-=sign(D.x)*f*(.30+.20*cr); else transformed.y+=f*.22*cr; } if(aMat.x>10.5&&aMat.x<11.5){ float w=aMat.y; transformed.x+=sin(w*7.-uWaveTime*6.)*.22*w; transformed.y-=w*w*.35; }
        vCol=vec4(aCol.rgb*aCol.rgb/65025.,skBurnt(aCol.w)); vMat=aMat; vSea=-999.;
        { vec3 wq=(modelMatrix*vec4(transformed,1.)).xyz; if(abs(wq.y)<9.&&aMat.x<9.5){ vec3 d,nn; float j; skWaves(wq.xz,5.,d,nn,j); skWaves(wq.xz-d.xz,5.,d,nn,j); vSea=d.y; } }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n skCut(vO); Surf SF=shipSurf(vO,normalize(vON),gl_FrontFacing);')
      .replace('#include <color_fragment>', 'diffuseColor.rgb=SF.col;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(SF.rough,.06,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=SF.metal;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+normalMatrix*SF.dn);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=SF.emi;')
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        #if NUM_POINT_LIGHTS == 0   // star shells normally arrive as a real point light from atmosphere.js
        if(uShipFlC.r+uShipFlC.g>1e-4){ vec3 fl=uShipFlP-vSkW; float fd=length(fl); vec3 fv=normalize((viewMatrix*vec4(fl/fd,0.)).xyz); reflectedLight.directDiffuse+=diffuseColor.rgb*uShipFlC*max(dot(normal,fv),0.)*(.318/(1.+fd*fd/30000.)); }
        #endif`)
      .replace('#include <opaque_fragment>', /* glsl */`
        if(uCamUnder>.5&&vSkW.y<1.){ float dp=max(0.,-vSkW.y); vec2 cq=vSkW.xz*.33+vSkW.y*vec2(.16,.11); float ct=uShipT*.9; // light that reaches a hull under water: absorbed with depth, moving net of caustics on what faces up
          float c1=sin(cq.x*1.9+ct+sin(cq.y*1.3-ct*.7)*1.6)+sin(cq.y*2.3-ct*.8+sin(cq.x*1.7+ct*.5)*1.7); float ca=pow(max(0.,1.-abs(c1)*.62),3.)*smoothstep(26.,2.,dp)*smoothstep(-.35,.7,vON.y);
          if(uUnderFog.w<=0.) outgoingLight*=exp(-dp*vec3(.05,.014,.012)); outgoingLight+=diffuseColor.rgb*uKeyColor*vec3(.55,.95,1.)*ca*.55; outgoingLight+=diffuseColor.rgb*(uWaterScatter*vec3(4.5,1.6,1.4)+uKeyColor*.015)*(.6-.4*vON.y)*smoothstep(90.,0.,dp);
          { vec3 wn=inverseTransformDirection(normal,viewMatrix); float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.)*smoothstep(-.15,.7,wn.y)+.1*max(wn.y,0.); if(gl_FrontFacing) outgoingLight+=(diffuseColor.rgb*.9+.03)*uWaterScatter*vec3(9.,7.,6.4)*rim*SF.ao*smoothstep(2.,14.,dp); } } // light from above on the upper edges, so that a wreck in the dark still has a shape
        #include <opaque_fragment>`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse*=SF.ao; reflectedLight.indirectSpecular*=SF.ao;');
  } });
  return m;
}
export function makeShipDepth(U, over = {}) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  d.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uTur: U.uTur, uPrtA: U.uPrtA, uPrtB: U.uPrtB, uCut: U.uCut, ...over }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; varying vec3 vO;' + SHARED_VERT).replace('#include <begin_vertex>', 'vO=position; vec3 transformed=skTurP(position,aCol.w);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;' + CUT_GLSL).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n skCut(vO);'); };
  d.customProgramCacheKey = () => 'skShipDepth'; return d;
}
/** rigging, rails, thin poles: screen-space ribbons, at least one pixel wide with matching transparency */
export function makeLineMaterial(env, U, over = {}, res) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...env.uniforms, uTur: U.uTur, uPrtA: U.uPrtA, uPrtB: U.uPrtB, uCut: U.uCut, uRes: res, ...over },
    vertexShader: SHARED_VERT + /* glsl */`attribute vec3 aOther, aSide, aCol; uniform vec2 uRes; varying vec3 vO, vC, vW; varying float vA, vS, vPx;
    void main(){ vec3 p=skTurP(position,aSide.z), o=skTurP(aOther,aSide.z); vO=position; vC=aCol; vec4 wp=modelMatrix*vec4(p,1.); vW=wp.xyz; vec4 v=viewMatrix*wp, w=viewMatrix*modelMatrix*vec4(o,1.);
      float nearZ=-.45; if(v.z>nearZ&&w.z<nearZ) v=mix(v,w,(v.z-nearZ)/(v.z-w.z)); else if(w.z>nearZ&&v.z<nearZ) w=mix(w,v,(w.z-nearZ)/(w.z-v.z));
      vec4 c=projectionMatrix*v, d=projectionMatrix*w; vec2 a=c.xy/c.w*uRes, b=d.xy/d.w*uRes; vec2 t=b-a; float l=length(t); t=l>1e-4?t/l:vec2(1.,0.); vec2 n=vec2(-t.y,t.x);
      float px=aSide.y*projectionMatrix[1][1]*uRes.y*.5/max(-v.z,.1); float W=max(px,1.)+1.; vA=min(px,1.); vPx=W; vS=aSide.x*W; c.xy+=n*aSide.x*W/uRes*c.w; gl_Position=c; }`,
    fragmentShader: CUT_GLSL + FOG_GLSL + /* glsl */`varying vec3 vO, vC, vW; varying float vA, vS, vPx;
    void main(){ skCut(vO); float a=vA*clamp((vPx-abs(vS))*.5+.0,0.,1.); a=min(a,vA); if(a<.01) discard; vec3 amb=mix(uHorizon,uZenith,.5)*.75+uFlash*.3; vec3 col=vC*(amb+uKeyColor*max(uKeyDir.y*.5+.25,.1)*.32); gl_FragColor=vec4(skFog(col,vW),a); }` });
}
