// One uber PBR material for the whole control room: chipped paint, brass, wet steel, deck plates, cloth, dial faces, lamp glass.
import * as THREE from 'three';
import { VOX } from './voxel.js';
export const MAXL = 4; // analytic lamps besides the one real shadow-casting SpotLight
const G = (a) => a.map((x) => x.toFixed(4)).join(',');
export function makeUniforms(noise, vox, atlas) {
  const v4 = () => Array.from({ length: MAXL }, () => new THREE.Vector4()), v3 = () => Array.from({ length: MAXL }, () => new THREE.Vector3());
  return { uNoise: { value: noise }, uVox: { value: vox }, uAtlas: { value: atlas }, uT: { value: 0 }, uWet: { value: 0.25 }, uWaterY: { value: -1 }, uUp: { value: new THREE.Vector3(0, 1, 0) },
    uLPos: { value: v4() }, uLCol: { value: v3() }, uLDir: { value: v4() },          // pos + size | radiant colour | axis + cos(outer) (-2 = omni)
    uEnvTint: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3() }, uLampA: { value: new THREE.Vector3() }, uLampB: { value: new THREE.Vector3() }, uLampC: { value: new THREE.Vector3() }, uLampD: { value: new THREE.Vector3() }, uLampE: { value: new THREE.Vector3() },
    uHaze: { value: 0.05 }, uSpPos: { value: new THREE.Vector3() }, uSpDir: { value: new THREE.Vector3(0, -1, 0) }, uSpCol: { value: new THREE.Vector3() }, uSpCos: { value: new THREE.Vector2(0.5, 0.8) }, uSpMat: { value: new THREE.Matrix4() }, uRadium: { value: 0.02 }, uBreath: { value: 0 },
    uPool: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, -1)) } }; // wet places under burst pipes: x, z, radius, amount
}
export const ROOM_GLSL = /* glsl */`
precision highp sampler3D;
uniform sampler2D uNoise, uAtlas; uniform sampler3D uVox; uniform float uT, uWet, uWaterY, uHaze, uRadium; uniform vec3 uUp;
uniform vec4 uLPos[${MAXL}], uLDir[${MAXL}]; uniform vec3 uLCol[${MAXL}]; uniform vec3 uEnvTint, uAmb, uLampA, uLampB, uLampC, uLampD, uLampE, uSpPos, uSpDir, uSpCol; uniform vec2 uSpCos; uniform mat4 uSpMat; uniform vec4 uPool[4];
const vec3 VMIN=vec3(${G(VOX.min)}), VINV=1./vec3(${G(VOX.size)}); const float VC=${VOX.cell.toFixed(3)};
float vox(vec3 p,float lod){ return textureLod(uVox,(p-VMIN)*VINV,lod).r; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float voxAO(vec3 p,vec3 n){ // 5 cones
  vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0.,1.,0.)):cross(n,vec3(1.,0.,0.))), b=cross(n,t); float o=0.;
  for(int i=0;i<5;i++){ vec3 d= i==0?n: normalize(n*.55+ (i<3? t*(i==1?1.:-1.) : b*(i==3?1.:-1.))*.85);
    vec3 q=p+n*VC*1.1; float a=vox(q+d*.05,0.)*.5; a+=(1.-a)*vox(q+d*.13,1.)*.75; a+=(1.-a)*vox(q+d*.30,2.)*.7; a+=(1.-a)*vox(q+d*.6,3.)*.45; o+=a*(i==0?.32:.17); }
  return clamp(1.-o,0.,1.); }
float voxShadow(vec3 p,vec3 n,vec3 l,float dist,float j){ float v=1., t=VC*(1.8+j*.3); vec3 q=p+n*VC*1.3; dist-=.16;
  for(int i=0;i<9;i++){ if(t>dist) break; float lod=clamp(log2(1.+t*2.2),0.,2.); float o=vox(q+l*t,lod); v*=1.-smoothstep(.12,.75,o)*.8; if(v<.04) break; t*=1.38; t+=.035; } return v; }
// analytic single scattering of a point light along the view ray, after I. Dykeman "Simple fog shader" and M. Macklin's in-scattering integral (via H. Olejnik)
float inscat(vec3 ro,vec3 rd,float d,vec3 lp,float s){ vec3 q=ro-lp; float b=dot(rd,q); float h=sqrt(max(dot(q,q)-b*b,0.)+s*s); return (atan((d+b)/h)-atan(b/h))/h; }
vec3 roomHaze(vec3 col,vec3 wp,vec2 frag
#ifdef HAZE_SHADOW
 , sampler2DShadow sm
#endif
){ vec3 ro=cameraPosition, rd=wp-ro; float d=length(rd); rd/=max(d,1e-4); vec3 hz=vec3(0.);
  for(int i=0;i<${MAXL};i++) hz+=uLCol[i]*inscat(ro,rd,d,uLPos[i].xyz,uLPos[i].w)*(uLDir[i].w>.6?.05:uLDir[i].w>-1.5?.25:i==2?.10:.30);
  // equiangular samples (Kulla & Fajardo, "Importance Sampling of Area Lights in Participating Media") through the shaded lamp's cone, with the real shadow map
  vec3 q=uSpPos-ro; float tl=dot(q,rd), h=sqrt(max(dot(q,q)-tl*tl,1e-4)+.0006); float a=atan(-tl/h), b=atan((d-tl)/h), j=ign(frag), s=0.;
  for(int i=0;i<7;i++){ float t=tl+h*tan(mix(a,b,(float(i)+j)/7.)); vec3 p=ro+rd*t, l=normalize(p-uSpPos); float w=smoothstep(uSpCos.x-.03,uSpCos.y,dot(l,uSpDir)); 
    if(w>0.){
    #ifdef HAZE_SHADOW
      vec4 sc=uSpMat*vec4(p,1.); sc.xyz/=sc.w; w*=texture(sm,vec3(sc.xy,sc.z-.002));
    #endif
      float dn=texture2D(uNoise,p.xy*.23+vec2(uT*.006,p.z*.2)).r*texture2D(uNoise,p.zy*.4-vec2(uT*.009,uT*.004)).r; w*=.7+4.2*dn; } s+=w; }
  hz+=uSpCol*s/7.*(b-a)/h;
  return col*exp(-d*uHaze*.6)+hz*uHaze*.0796; }
`;
const VH = 'attribute vec4 aMat; attribute float aEm; varying vec4 vM; flat varying float vEm, vTy; varying vec3 vP, vN0, vW, vWN; varying vec2 vUv0;\n';
export function uberMaterial(U, { breath = false, skin = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VH + (breath ? 'uniform float uBreath;' : ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${breath ? 'transformed+=normal*uBreath*smoothstep(.45,.15,abs(position.y-1.0))*.006;' : ''}
        vP=position; vN0=normal; vM=aMat; vTy=aMat.w; vEm=aEm; vUv0=uv; vec4 wq=vec4(transformed,1.); vec3 wn=normal;
        #ifdef USE_INSTANCING
          wq=instanceMatrix*wq; wn=mat3(instanceMatrix)*wn;
        #endif
        vW=(modelMatrix*wq).xyz; vWN=mat3(modelMatrix)*wn;`); // a skinned man moves after this point
    if (skin) sh.vertexShader = sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz; vWN=mat3(modelMatrix)*mat3(skinMatrix)*normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vM; flat varying float vEm, vTy; varying vec3 vP, vN0, vW, vWN; varying vec2 vUv0; uniform mat3 normalMatrix; uniform mat4 modelMatrix;')
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
        #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF)
        #if NUM_SPOT_LIGHT_SHADOWS > 0
        #define HAZE_SHADOW
        #endif
        #endif
        ${ROOM_GLSL}
        vec4 tri(vec3 p,vec3 w,out vec3 g){ vec4 a=texture2D(uNoise,p.zy),b=texture2D(uNoise,p.xz),c=texture2D(uNoise,p.xy); vec2 ga=a.yz*2.-1., gb=b.yz*2.-1., gc=c.yz*2.-1.;
          g=w.x*vec3(0.,ga.y,ga.x)+w.y*vec3(gb.x,0.,gb.y)+w.z*vec3(gc.x,gc.y,0.); return a*w.x+b*w.y+c*w.z; }`)
      .replace('#include <metalnessmap_fragment>', /* glsl */`
        float wet=uWet; for(int i=0;i<4;i++) if(uPool[i].w>.001) wet+=uPool[i].w*smoothstep(uPool[i].z,uPool[i].z*.3,length(vW.xz-uPool[i].xy));
        float metalnessFactor=vM.y; int ty=int(vTy+.5); roughnessFactor=vM.x; vec3 bump=vec3(0.); vec3 gN=normalize(vWN)*(gl_FrontFacing?1.:-1.); float ao=voxAO(vW,gN); vec3 emis=vec3(0.);
        vec3 on=normalize(vN0), tw=pow(abs(on),vec3(5.)); tw/=tw.x+tw.y+tw.z; vec3 g1,g2;
        vec4 n1=tri(vP*.55,tw,g1), n2=tri(vP*2.7+.37,tw,g2); float mould=n1.r*.62+n2.r*.38;
        vec3 alb=diffuseColor.rgb; float flatK=smoothstep(9.,3.,length(fwidth(on))/max(length(fwidth(vP)),1e-5)); // 0 on pipes: no vertical dirt runs around them
        if(ty==0){ // enamel paint over primer over steel
          float w=vM.z+(.45-ao)*.18; float m=mould+(n2.a-.5)*.10; float th=mix(.90,.50,clamp(w,0.,1.)); float chip=smoothstep(th,th+.018,m), prim=smoothstep(th-.035,th-.01,m)-chip;
          float run=texture2D(uNoise,vec2((vP.x+vP.z)*1.9,vP.y*.13)).r; float grime=smoothstep(.45,.8,run)*(1.-abs(on.y))*.42*flatK+smoothstep(.75,.2,ao)*.45; 
          alb*=.80+.42*n1.r; alb*=mix(vec3(1.),vec3(.42,.33,.22),clamp(grime,0.,.85));
          float rust=smoothstep(.45,.62,n2.r); vec3 st=mix(vec3(.30,.29,.28),vec3(.16,.062,.022),rust);
          alb=mix(alb,vec3(.20,.075,.035),prim*.8); alb=mix(alb,st,chip); metalnessFactor=mix(metalnessFactor,.9*(1.-rust),chip);
          roughnessFactor=mix(roughnessFactor+(n2.r-.5)*.28+grime*.2,mix(.38,.85,rust),chip);
          bump=g1*.05+g2*.10*(.5+chip+rust*chip)+ g2*prim*.5;
        } else if(ty==1){ // bare metal / brass
          float tarn=smoothstep(.40,.78,mould+vM.z*.22-.05); alb*=mix(vec3(1.),vec3(.34,.27,.20),tarn*.9); alb*=mix(.35,1.,smoothstep(.1,.7,ao)); roughnessFactor=clamp(roughnessFactor+tarn*.35+(n2.r-.5)*.2,.08,1.); metalnessFactor*=1.-tarn*.35; bump=g2*.05+g1*.02;
        } else if(ty==2){ // chequered deck plate
          vec2 q=vP.xz*17.; vec2 id=floor(q); vec2 f=fract(q)-.5; float s=mod(id.x+id.y,2.)*2.-1.; f=vec2(f.x+s*f.y,f.y-s*f.x)*.7071; vec2 e=f/vec2(.46,.13); float r2=dot(e,e); float lug=smoothstep(1.,.45,r2);
          vec2 gd=(-2.*e/vec2(.46,.13))*step(r2,1.)*step(.35,r2)*.055; gd=vec2(gd.x-s*gd.y,s*gd.x+gd.y)*.7071; float up=step(.7,on.y);
          float pud=smoothstep(.50,.62,n1.r+wet*.22+(.5-ao)*.1); 
          alb*=.6+.7*n1.r; alb=mix(alb,alb*.35,1.-smoothstep(.2,.8,ao)); float rub=lug*smoothstep(.35,.6,n1.a+n2.r*.4); metalnessFactor=mix(.55,.95,rub*up); alb=mix(alb,vec3(.42,.40,.37),rub*.7*up);
          roughnessFactor=mix(mix(.55,.33,rub),.07,pud*up); bump=mix(vec3(-gd.x,0.,-gd.y)*up*1.0+g2*.1,g1*.015,pud*.85); alb=mix(alb,alb*.5,pud*.7*up);
        } else if(ty==3||ty==9){ alb*=.62+.7*n2.r; bump=g1*.22+g2*.16; roughnessFactor+=(n2.r-.5)*.25; if(ty==9){ float k=sin((vP.x+vP.z*.6)*760.)*.5+.5; alb*=.86+.2*k; bump+=vec3(cos((vP.x+vP.z*.6)*760.)*.11,0.,0.); }
        } else if(ty==4){ vec4 at=texture2D(uAtlas,vUv0); alb*=at.rgb*at.rgb; emis=at.rgb*at.rgb*uRadium; float sm=smoothstep(.5,.8,n1.r); alb*=1.-.3*sm; roughnessFactor=vM.x+sm*.25+n2.r*.05;
        } else if(ty==5){ vec3 le=vEm<1.5?uLampA:vEm<2.5?uLampB:vEm<3.5?uLampC:vEm<4.5?uLampD:uLampE; float f=max(dot(normalize(cameraPosition-vW),gN),0.); emis=le*(.35+.65*f*f*f); 
        } else if(ty==6){ float gr=texture2D(uNoise,vec2(vP.x*2.6+vP.y*2.,vP.z*.24)).r; alb*=.45+1.1*gr; bump=g2*.04; roughnessFactor+=(gr-.5)*.3;
        } else if(ty==7){ alb*=.7+.5*n2.r; bump=g2*.10; }
        else { bump=g2*.04; }
        // condensation beads + film on cold paint and steel; everything below the flood line is soaked
        float soak=smoothstep(.10,-.02,dot(vW,uUp)-uWaterY+(n1.r-.5)*.12); 
        if(ty<2){ float bead=smoothstep(.30,.12,texture2D(uNoise,(tw.x>.5?vP.zy:tw.y>.5?vP.xz:vP.xy)*3.1).a)*smoothstep(.62-wet*.3,.8-wet*.25,n1.r+.12); roughnessFactor=mix(roughnessFactor,.10,bead*.8); bump+=g2*bead*.35;
          float film=smoothstep(.52,.66,texture2D(uNoise,vec2((vP.x+vP.z)*3.1,vP.y*.22+uT*.012)).r+wet*.18-.06)*(1.-abs(on.y)*.8)*(.15+.85*flatK); roughnessFactor=mix(roughnessFactor,.16,film*.7); alb*=1.-film*.25; }
        roughnessFactor=mix(roughnessFactor,.12,soak*.85); alb*=1.-soak*.5;
        diffuseColor.rgb=alb; roughnessFactor=clamp(roughnessFactor,.06,1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 bn=on-(bump-dot(bump,on)*on)*1.6; vec3 d=normalMatrix*(normalize(bn)-on); normal=normalize(normal+d*(gl_FrontFacing?1.:-1.)); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=emis; if(ty==3||ty==7||ty==9){ float nv=max(dot(normal,normalize(vViewPosition)),0.); totalEmissiveRadiance+=uEnvTint*pow(1.-nv,3.)*(.02+alb*.5)*.55*ao*smoothstep(-.6,.6,gN.y+.35*gN.x); }')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        { reflectedLight.directDiffuse*=mix(.45,1.,ao); reflectedLight.directSpecular*=mix(.3,1.,ao); float jt=ign(gl_FragCoord.xy); IncidentLight L; L.visible=true;
          for(int i=0;i<${MAXL};i++){ vec3 lv=uLPos[i].xyz-vW; float d=length(lv); lv/=d; if(dot(gN,lv)<-.25) continue; float at=1./(d*d+uLPos[i].w*uLPos[i].w); at*=pow(clamp(1.-pow(d/7.5,4.),0.,1.),2.); if(uLDir[i].w>-1.5) at*=smoothstep(uLDir[i].w,uLDir[i].w+.35,dot(-lv,uLDir[i].xyz)); 
            vec3 c=uLCol[i]*at; if(max(c.r,max(c.g,c.b))<.0015) continue; c*=voxShadow(vW,gN,lv,d,jt)*mix(.5,1.,ao);
            L.direction=normalize((viewMatrix*vec4(lv,0.)).xyz); L.color=c; RE_Direct(L,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); } }`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        irradiance*=uEnvTint; radiance*=uEnvTint*smoothstep(.12,.75,ao); irradiance+=uAmb;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=ao*ao; reflectedLight.indirectSpecular*=mix(.25,1.,ao);')
      .replace('#include <fog_fragment>', `
        #ifdef HAZE_SHADOW
          gl_FragColor.rgb=roomHaze(gl_FragColor.rgb,vW,gl_FragCoord.xy,spotShadowMap[0]);
        #else
          gl_FragColor.rgb=roomHaze(gl_FragColor.rgb,vW,gl_FragCoord.xy);
        #endif`);
  };
  m.customProgramCacheKey = () => 'sk-interior' + (breath ? 'b' : '') + (skin ? 's' : ''); return m;
}
