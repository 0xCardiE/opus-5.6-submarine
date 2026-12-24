// Low-frequency sky radiance used by the sky dome, water reflections and aerial fog, so they always match.
// vec3 skSky(vec3 dir) -> linear HDR radiance, no sun disc, no clouds. Evaluated per ocean pixel and per fogged pixel: keep it cheap.
// Two-exponential haze gradient + sun/moon aureole + low-sun horizon band + anti-solar "belt of Venus".
export const SKY_GLSL = /* glsl */`
#ifndef SK_SKY
#define SK_SKY
uniform vec3 uZenith, uHorizon, uGlow, uSunDir, uMoonDir, uKeyDir, uKeyColor;
uniform float uNight, uAurora, uFlash; uniform vec3 uBoltDir, uBoltPos, uBoltCol;
// lightning: the rain and the haze in its direction light up, strongest low over the sea
vec3 skBolt(vec3 d){ float h=max(d.y,0.), q=dot(d.xz,uBoltDir.xz)/(length(d.xz)*length(uBoltDir.xz)+1e-3)*.5+.5, q4=q*q*q*q; return uBoltCol*(.05+.12*q4+(.20*q4*q4+.55*pow(q,60.))*exp(-h*4.5)); }
vec3 skSky(vec3 d){
  float h=max(d.y,0.), haze=exp(-h*3.);
  vec3 c=mix(uZenith,uHorizon,.6*haze+.4*exp(-h*12.));
  vec3 g=uAurora>.01?vec3(0.,.1,-.995):(uSunDir.y>-0.2?uSunDir:uMoonDir);
  float m=max(dot(d,g),0.), m2=m*m, m4=m2*m2, m8=m4*m4, m32=m8*m8; m32*=m32;
  float az=dot(d.xz,g.xz)/(length(d.xz)*length(g.xz)+1e-3)*.5+.5;
  float low=clamp((.32-g.y)*2.6,0.,1.);
  c+=uGlow*(.3*m4*haze+.28*m32+low*.45*az*az*az*az*exp(-h*8.));
  float tw=low*clamp(1.-uNight*1.2,0.,1.), b=h-.13;
  c+=uHorizon*vec3(.34,.1,.2)*tw*(1.-az)*exp(-b*b*70.);
  if(uBoltCol.g>0.) c+=skBolt(d);
  return c+uFlash*vec3(.5,.55,.7);
}
#endif
`;
