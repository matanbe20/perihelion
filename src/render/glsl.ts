/** Shared GLSL. Planet-space convention: world axes, origin at the body centre, unit = equatorial radius. */
export const MAX_OCC = 4;

export const NOISE = /* glsl */ `
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s; }
float fbm3(vec3 p){ float s=0.,a=.5; for(int i=0;i<3;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s/.875; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

/** Fraction of the solar disc left visible from P, with true umbra and penumbra from disc overlap */
export const ECLIPSE = /* glsl */ `
uniform vec3 uSun; uniform float uSunR; uniform vec4 uOcc[${MAX_OCC}]; uniform int uOccN;
float discCover(float s,float a,float b){ // share of disc a (sun) hidden by disc b at separation s
  if(s>=a+b) return 0.; float m=min(1.,(b*b)/(a*a)); if(s<=abs(a-b)) return b>=a?1.:m;
  float x=clamp((s*s+a*a-b*b)/(2.*s*a),-1.,1.), y=clamp((s*s+b*b-a*a)/(2.*s*b),-1.,1.);
  float k=a*a*acos(x)+b*b*acos(y)-.5*sqrt(max(0.,(-s+a+b)*(s+a-b)*(s-a+b)*(s+a+b)));
  return clamp(k/(3.14159265*a*a),0.,1.); }
float sunVis(vec3 P){ vec3 L=uSun-P; float ds=length(L); L/=ds; float a=uSunR/ds,v=1.;
  for(int i=0;i<${MAX_OCC};i++){ if(i>=uOccN) break; vec3 O=uOcc[i].xyz-P; float d=length(O); O/=d; if(dot(O,L)<=0.||d<uOcc[i].w) continue;
    v*=1.-discCover(length(cross(O,L)),a,uOcc[i].w/d); } return v; }
`;

/** Optical depth helpers (Chapman grazing-incidence approximation after C. Schueler) */
export const ATMO = /* glsl */ `
uniform vec3 uBetaR,uBetaM,uBetaA; uniform float uHR,uHM,uTop,uMieG,uGain; uniform vec3 uPole; uniform float uSq;
vec3 squash(vec3 v){ return v+uPole*dot(v,uPole)*uSq; } // ellipsoid -> unit sphere
float chap(float H,float r,float mu){ float X=1./H,h=(r-1.)/H,c=sqrt(X+h);
  if(mu>=0.) return H*c/(c*mu+1.)*exp(-h);
  float x0=sqrt(max(0.,1.-mu*mu))*(X+h),c0=sqrt(x0); return H*(2.*c0*exp(clamp(X-x0,-60.,30.))-c/(1.-c*mu)*exp(-h)); }
vec3 sunTau(float r,float mu){ float m=chap(uHR,r,mu); return uBetaR*m*1.253+uBetaM*chap(uHM,r,mu)*1.253+uBetaA*m*1.253; }
`;

export const VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform mat3 uRot; uniform vec3 uShape; uniform float uShell;
varying vec3 vN,vP,vO; varying vec2 vUv;
void main(){ vUv=uv; vO=position; vP=uRot*(position*uShape)*uShell; vN=normalize(uRot*(normal/uShape));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  #include <logdepthbuf_vertex>
}`;

const CUT = /* glsl */ `
uniform float uCut; uniform vec3 uCutA,uCutB,uCutP;
bool inCut(vec3 p){ return uCut>.001&&dot(p,uCutA)>0.&&dot(p,uCutB)>0.&&dot(p,uCutP)>0.; }
`;

export const PLANET_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vN,vP,vO; varying vec2 vUv;
uniform sampler2D uMap; uniform vec2 uTexel; uniform vec3 uCam,uTint; uniform float uLight,uBump,uTime,uNear,uHasTex,uFill,uFlow,uSat; uniform vec3 uOccGlow;
#ifdef EARTH
uniform sampler2D uNight,uCloud,uAux; uniform float uCloudShift; uniform vec3 uMag;
#endif
#ifdef RING
uniform sampler2D uRingTex; uniform vec2 uRingR; uniform float uRingOn;
#endif
${NOISE}${ECLIPSE}${ATMO}${CUT}
float lum(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
#ifdef ROCK
// Crater field used only close up, where the photographic maps run out of pixels
float crater(vec3 p){ vec3 i=floor(p),f=fract(p); float h=0.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z),o=h33(i+g); float r=.18+.28*o.x; float d=length(g+o*.8+.1-f)/r; h+=(d<1.?(d*d*d-1.)*.5:0.)*r+exp(-(d-1.)*(d-1.)*26.)*.22*r; } return h; }
float detail(vec3 p){ return crater(p*26.)*.030+crater(p*83.)*.0105+crater(p*240.)*.0038+(fbm3(p*140.)-.5)*.0035; }
#endif
void main(){
  #include <logdepthbuf_fragment>
  if(inCut(vP)) discard;
  vec3 N=normalize(vN),V=normalize(uCam-vP),L=normalize(uSun-vP);
  vec3 E=normalize(cross(uPole,N)+1e-5),Nn=cross(N,E); // local east / north
  float cosLat=max(.08,sqrt(max(0.,1.-vO.y*vO.y))); vec3 G=N; // geometric normal
  vec3 alb; float spec=0.; vec3 emit=vec3(0.);
  vec2 uv=vUv;
  #ifdef GAS
    // slow zonal shear: each band drifts at its own rate and small eddies curl through it
    float lat=vO.y; vec3 q=vO*vec3(6.,22.,6.); float n1=fbm3(q+vec3(uTime*.02,0.,uTime*.013)),n2=fbm3(q.zxy*1.3-uTime*.017);
    vec2 w=(vec2(n1,n2)-.5); uv+=w*vec2(.0042/cosLat,.0024)*uFlow;
  #endif
  vec3 tex=mix(vec3(.45),texture2D(uMap,uv).rgb,uHasTex); alb=max(vec3(0.),mix(vec3(lum(tex)),tex,uSat))*uTint;
  #ifdef GAS
    float fine=fbm3(vO*vec3(34.,150.,34.)+vec3(w*9.,uTime*.03)); float fine2=fbm3(vO*vec3(120.,520.,120.)+vec3(w*22.,0.));
    alb*=1.+((fine-.5)*.30+(fine2-.5)*.26*uNear)*uFlow;
  #endif
  #ifdef CLOUD
    float cw=fbm3(vO*vec3(3.,9.,3.)+uTime*.01); alb*=.94+.14*cw;
  #endif
  #ifdef ROCK
    vec2 d=uTexel*1.25; float hx=lum(texture2D(uMap,uv+vec2(d.x,0.)).rgb)-lum(texture2D(uMap,uv-vec2(d.x,0.)).rgb), hy=lum(texture2D(uMap,uv+vec2(0.,d.y)).rgb)-lum(texture2D(uMap,uv-vec2(0.,d.y)).rgb);
    N=normalize(N-uBump*uHasTex*(E*hx/max(cosLat,.35)+Nn*hy));
    if(uNear>.01){ float e=.0011; float d0=detail(vO); vec3 ox=normalize(cross(vec3(0.,1.,0.),vO)+1e-5),oy=cross(vO,ox);
      float dx=(detail(vO+ox*e)-d0)/e,dy=(detail(vO+oy*e)-d0)/e; N=normalize(N-uNear*.85*(E*dx+Nn*dy)); alb*=1.+uNear*clamp(d0*9.,-.25,.35); }
  #endif
  float mu0=dot(N,L),mu=max(.02,dot(N,V)),gm=dot(G,L);
  float vis=sunVis(vP); vec3 sunC=vec3(1.);
  #ifdef ATM
    vec3 sp=squash(vP); float r=length(sp); float mg=dot(sp/r,normalize(squash(L))); sunC=exp(-min(sunTau(max(1.,r),max(mg,-.12)),vec3(30.))*.8);
  #endif
  #ifdef RING
    float dl=dot(L,uPole); float t=-dot(vP,uPole)/(abs(dl)<1e-4?1e-4:dl); if(t>0.){ vec3 q2=vP+L*t; float rr=length(q2),u=(rr-uRingR.x)/(uRingR.y-uRingR.x);
      if(u>0.&&u<1.){ float a=texture2D(uRingTex,vec2(u,.5),2.).a; float sl=max(.05,abs(dl)); vis*=mix(1.,exp(-a*1.5/ (sl*1.6+.35)),uRingOn); } }
  #endif
  vec3 col;
  #ifdef EARTH
    vec3 aux=texture2D(uAux,uv).rgb; float ocean=smoothstep(.25,.7,aux.b);
    vec2 nm=(aux.rg*2.-1.)*(1.-ocean)*1.5; vec3 Ng=normalize(G+E*nm.x+Nn*nm.y);
    vec2 cuv=vec2(uv.x+uCloudShift,uv.y); float c=texture2D(uCloud,cuv).r; vec2 ct=vec2(1./4096.,1./2048.);
    vec2 sh=vec2(dot(L,E)/cosLat,dot(L,Nn))*.0011/max(.22,gm); float cs=texture2D(uCloud,cuv+sh,1.).r; // cloud shadow falls away from the sun
    float cl=smoothstep(.06,.92,c); float ndl=max(0.,dot(Ng,L));
    alb=pow(alb,vec3(1.08))*mix(vec3(1.06,1.02,.98),vec3(.28,.50,.78),ocean);
    col=alb*ndl*(1.-.72*smoothstep(.1,.9,cs)*smoothstep(0.,.15,gm));
    vec3 H=normalize(L+V); float nh=max(0.,dot(G,H)),rough=.27+.09*fbm3(vO*70.); float a2=rough*rough*rough*rough; float D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.));
    float F=.02+.98*pow(1.-max(0.,dot(V,H)),5.); col+=ocean*min(D*F*1.1,1.1)*smoothstep(0.,.25,gm)*(1.-cl)*(1.-.6*smoothstep(.1,.9,cs))*vec3(1.,.95,.86);
    float gx=texture2D(uCloud,cuv+vec2(ct.x,0.)*1.5).r-texture2D(uCloud,cuv-vec2(ct.x,0.)*1.5).r,gy=texture2D(uCloud,cuv+vec2(0.,ct.y)*1.5).r-texture2D(uCloud,cuv-vec2(0.,ct.y)*1.5).r;
    vec3 Nc=normalize(G-.9*(E*gx/cosLat+Nn*gy)); float cd=max(0.,dot(Nc,L))*.85+.15*smoothstep(-.1,.3,gm);
    col=mix(col,vec3(.93,.95,.98)*cd,cl*.96);
    col*=vis*sunC*uLight;
    float night=1.-smoothstep(-.22,.02,gm*mix(.15,1.,vis)); vec3 nl=texture2D(uNight,uv).rgb; nl=max(vec3(0.),nl-vec3(.018,.02,.035)); nl=pow(nl,vec3(1.12))*vec3(1.2,.98,.70);
    col+=min(nl*2.3,vec3(1.35,1.1,.8))*night*(1.-cl*.82); col+=(alb*vec3(.8,.95,1.25)*.016+cl*vec3(.010,.013,.02))*night;
    // aurora: oval around the geomagnetic pole, only on the night side
    float ml=dot(normalize(vP),uMag); float ov=exp(-pow((abs(ml)-.921)/.017,2.)); vec3 ap=vO*vec3(9.,9.,9.); float cur=smoothstep(.42,.8,fbm3(ap*2.2+vec3(0.,uTime*.06,uTime*.04)))*(.5+.9*vn(ap*16.+uTime*.25));
    col+=ov*cur*night*(vec3(.08,.95,.42)*.5+vec3(.5,.1,.6)*.16*smoothstep(.921,.96,abs(ml)));
  #else
    #ifdef ROCK
      // Lommel-Seeliger / Lambert blend: dusty airless surfaces barely darken toward the full-phase limb
      float m0=max(0.,mu0); float ls=m0/(m0+mu)*2.; float f=mix(m0,ls*smoothstep(0.,.18,m0),LSMIX); f*=smoothstep(-.05,.06,gm);
      col=alb*f*vis*sunC*uLight;
      col+=alb*uOccGlow*(1.-vis)*max(0.,gm)*uLight;
    #else
      float m0=max(0.,mu0+.02)/1.02; float ld=pow(max(.001,mu),.28); col=alb*pow(m0,.92)*mix(.55,1.,ld)*1.12*vis*sunC*uLight;
    #endif
  #endif
  col+=alb*uFill*(.35+.65*mu);
  gl_FragColor=vec4(col+emit,1.);
}`;

export const ATMO_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vN,vP,vO; varying vec2 vUv; uniform vec3 uCam; uniform float uLight,uFade;
${NOISE}${ECLIPSE}${ATMO}${CUT}
void main(){
  #include <logdepthbuf_fragment>
  if(inCut(vP)) discard;
  vec3 ro=squash(vP),rd=normalize(squash(vP-uCam)),L=normalize(squash(uSun-vP));
  float b=dot(ro,rd),c=dot(ro,ro); float D=b*b-c+uTop*uTop; if(D<0.) discard; float t1=-b+sqrt(D);
  float G=b*b-c+1.; bool hit=G>0.&&b<0.; if(hit) t1=min(t1,-b-sqrt(G)); if(t1<=0.) discard;
  const int N=20; float ds=t1/float(N),j=.5+(ign(gl_FragCoord.xy)-.5)*.45; vec3 tau=vec3(0.),sum=vec3(0.),sumM=vec3(0.);
  float ecl=(sunVis(vP)+sunVis(vP+normalize(vP-uCam)*t1*.5)+sunVis(vP+normalize(vP-uCam)*t1))/3.;
  for(int i=0;i<N;i++){ vec3 p=ro+rd*ds*(float(i)+j); float r=length(p),h=max(0.,r-1.); float cut=smoothstep(uTop-1.,(uTop-1.)*.6,h); float dR=exp(-h/uHR)*ds*cut,dM=exp(-h/uHM)*ds*cut;
    vec3 dt=uBetaR*dR+uBetaM*dM+uBetaA*dR; float mu=dot(p/r,L); vec3 T=exp(-min(tau+dt*.5+sunTau(max(r,1.0001),mu),vec3(50.)));
    sum+=T*dR; sumM+=T*dM; tau+=dt; }
  float m=dot(rd,L),g=uMieG; float pR=.0596831*(1.+m*m),pM=.1193662*((1.-g*g)*(1.+m*m))/((2.+g*g)*pow(max(1e-3,1.+g*g-2.*g*m),1.5));
  vec3 I=(sum*uBetaR*pR+sumM*uBetaM*pM)*uLight*ecl*8.*uGain; 
  #ifdef GLOW
  float rm=sqrt(max(0.,c-b*b)),nt=smoothstep(.25,-.25,dot(normalize(ro),L)); if(!hit) I+=(vec3(.16,.42,.20)*exp(-pow((rm-1.0135)/.0022,2.))*.10+vec3(.10,.22,.42)*exp(-(rm-1.)/.004)*.07)*nt;
  #endif
 vec3 T=exp(-tau);
  gl_FragColor=vec4(I*uFade,(1.-dot(T,vec3(.333)))*uFade);
}`;

export const RING_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP; uniform sampler2D uRingTex; uniform vec2 uRingR; uniform vec3 uCam,uPole; uniform float uLight,uSq,uGainR,uFade,uGrain;
${NOISE}${ECLIPSE}
void main(){
  #include <logdepthbuf_fragment>
  float r=length(vP),u=(r-uRingR.x)/(uRingR.y-uRingR.x); if(u<0.||u>1.) discard;
  vec4 t=texture2D(uRingTex,vec2(u,.5)); vec3 L=normalize(uSun-vP),V=normalize(uCam-vP);
  float fw=fwidth(r); float fine=0.,amp=1.; float fq=420.; for(int i=0;i<4;i++){ float k=1.-smoothstep(.25,.7,fw*fq); fine+=(vn(vec3(r*fq,float(i)*7.3,0.))-.5)*amp*k; amp*=.75; fq*=3.1; }
  t.a=clamp(t.a*(1.+fine*.55*uGrain),0.,1.);
  float sl=dot(L,uPole),sv=dot(V,uPole); bool lit=sl*sv>0.; float asl=abs(sl),asv=max(.03,abs(sv));
  float tauN=-log(max(.015,1.-t.a*.97)); // normal optical depth from the measured opacity
  float A=1.-exp(-tauN*(.25+.75/max(asv,.12)*.45+.3)); // slant opacity
  float mu0=max(asl,.015),R;
  mu0=pow(mu0,.62); if(lit) R=mu0/(mu0+asv)*(1.-exp(-tauN*(1./mu0+1./asv)))*2.1; else R=mu0/max(.02,abs(mu0-asv)+.02)*abs(exp(-tauN/max(mu0,asv))-exp(-tauN/min(mu0,asv)))*1.2;
  float ph=dot(L,V); R*=.82+.35*pow(max(0.,ph),24.)+.3*max(0.,-ph); // opposition surge and forward scatter
  // planet shadow across the rings with a solar-penumbra edge
  vec3 P=vP+uPole*dot(vP,uPole)*uSq,Ls=normalize(L+uPole*dot(L,uPole)*uSq); float b=dot(P,Ls); float miss=sqrt(max(0.,dot(P,P)-b*b)); float pen=max(.004,-b*uSunR/length(uSun)); float sh=b<0.?smoothstep(1.-pen,1.+pen,miss):1.;
  float vis=sunVis(vP); float edge=smoothstep(0.,.004,u)*smoothstep(1.,.996,u);
  vec3 tc=mix(vec3(dot(t.rgb,vec3(.3,.59,.11))),t.rgb,.4)*vec3(1.05,1.,.90); vec3 col=pow(tc,vec3(1.1))*R*sh*vis*uLight*uGainR;
  col+=t.rgb*.006*(1.-sh)*A; float a=A*edge*uFade; gl_FragColor=vec4(col*edge*uFade,a);
}`;

export const SUN_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vN,vP,vO; varying vec2 vUv; uniform sampler2D uMap; uniform vec3 uCam; uniform float uTime,uPower,uNear,uHasTex;
${NOISE}${CUT}
float cells(vec3 p){ vec3 i=floor(p),f=fract(p); float a=9.,b=9.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z),o=h33(i+g); o=.5+.42*sin(uTime*.7+6.2831*o); vec3 r=g+o-f; float d=dot(r,r); if(d<a){b=a;a=d;}else if(d<b)b=d; } return sqrt(b)-sqrt(a); }
void main(){
  #include <logdepthbuf_fragment>
  if(inCut(vP)) discard;
  vec3 N=normalize(vN),V=normalize(uCam-vP); float mu=max(0.,dot(N,V));
  vec3 p=vO; float t=uTime*.03; vec3 w=vec3(fbm3(p*3.+t),fbm3(p.yzx*3.-t),fbm3(p.zxy*3.+t*.7))-.5;
  float big=fbm(p*4.+w*2.4+t); float net=cells(p*38.+w*9.); float gran=uNear>.02?cells(p*210.+w*14.)*.65+cells(p*95.+w*11.)*.35:.4;
  float tx=mix(.5,texture2D(uMap,vUv+w.xy*.006).g,uHasTex);
  float v=.50+.62*(big-.45)+.42*(tx-.45)+.13*(1.-.9*uNear)*(smoothstep(0.,.5,net)-.5)+.17*uNear*(smoothstep(0.,.55,gran)-.5);
  float belt=smoothstep(.62,.35,abs(p.y))*smoothstep(.06,.2,abs(p.y))*smoothstep(.50,.62,vn(p*3.1+7.)); float sn=vn(p*15.+w*5.+3.)*.72+vn(p*34.+w*7.)*.22+vn(p*120.)*.06; float fil=vn(p*260.+w*30.); float spot=smoothstep(.70,.745,sn+fil*.012)*(.40+.12*fil)+smoothstep(.765,.79,sn)*.6; v=mix(v,.12,clamp(spot,0.,1.)*belt); 
  float fac=smoothstep(.55,.72,fbm3(p*9.+w*3.+3.))*(1.-mu); v+=fac*.5;
  float ld=1.-.62*(1.-mu)-.12*(1.-mu*mu); v=clamp(v,0.,1.5);
  vec3 c=mix(vec3(.20,.03,.005),vec3(1.,.30,.04),smoothstep(0.,.42,v)); c=mix(c,vec3(1.,.60,.18),smoothstep(.36,.75,v)); c=mix(c,vec3(1.,.90,.66),smoothstep(.78,1.25,v));
  gl_FragColor=vec4(c*(.35+v)*ld*uPower,1.);
}`;

export const CORONA_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vQ; uniform float uTime,uPower,uSize;
${NOISE}
void main(){
  #include <logdepthbuf_fragment>
  float r=length(vQ)*uSize; if(r<.97||r>uSize) discard; vec2 d=normalize(vQ); float h=r-1.;
  float t=uTime*.02; float st=fbm(vec3(d*2.6,h*.32-t)); float ray=pow(vn(vec3(d*9.,h*.15+t)),2.)*.8+pow(vn(vec3(d*26.,t*1.4)),3.)*.5;
  float eq=.62+.5*pow(abs(d.x),2.); // streamers concentrate near the solar equator
  float K=.95*exp(-h*5.5)+.26*eq*(.45+st+ray)*pow(max(r,1.),-3.6)+.045*pow(max(r,1.),-1.9);
  float arc=smoothstep(.62,.86,fbm3(vec3(d*5.5,t*3.)))*exp(-pow((h-.045)/.035,2.)); // prominences
  float fade=smoothstep(uSize,uSize*.45,r)*smoothstep(.97,1.005,r);
  vec3 c=mix(vec3(1.,.86,.70),vec3(1.,.95,.92),smoothstep(0.,1.5,h))*K+vec3(1.,.24,.10)*arc*1.1;
  gl_FragColor=vec4(c*fade*uPower,1.);
}`;

export const CUTFACE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vO; uniform float uR[5]; uniform vec3 uC[5]; uniform float uG[5]; uniform int uNL; uniform float uTime,uShow,uIn;
${NOISE}
void main(){
  #include <logdepthbuf_fragment>
  float r=length(vO)*uIn; if(r>1.) discard; vec3 c=uC[0]; float g=uG[0],rim=0.;
  float wob=(fbm3(vO*9.)-.5)*.012;
  for(int i=0;i<5;i++){ if(i>=uNL) break; float k=smoothstep(uR[i]+.0035,uR[i]-.0035,r+wob*step(.5,float(i))); c=mix(c,uC[i],k); g=mix(g,uG[i],k); rim=max(rim,exp(-pow((r+wob-uR[i])/.006,2.))*step(.5,float(i))); }
  float n=fbm(vO*14.+vec3(0.,uTime*.05*g,uTime*.03*g)); float n2=fbm3(vO*60.);
  c*=.72+.42*n+.16*(n2-.5); c*=1.+.35*rim; c*=.62+g*.95; c*=mix(.80,1.08,smoothstep(1.,0.,r)); c*=1.-.35*exp(-pow((1.-r)/.012,2.));
  gl_FragColor=vec4(c*uShow,1.);
}`;

/** screen-space polyline with per-vertex alpha */
export const LINE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aA,aB; uniform vec2 uRes; uniform float uWidth; varying float vA,vE;
void main(){ vec4 a=modelViewMatrix*vec4(aA.xyz,1.),b=modelViewMatrix*vec4(aB.xyz,1.); float nz=-1e-4;
  if(a.z>nz&&b.z>nz){ gl_Position=vec4(2.,2.,2.,1.); vA=0.; return; }
  if(a.z>nz) a=mix(a,b,(nz-a.z)/(b.z-a.z)); else if(b.z>nz) b=mix(b,a,(nz-b.z)/(a.z-b.z));
  vec4 ca=projectionMatrix*a,cb=projectionMatrix*b; vec2 sa=ca.xy/ca.w*uRes,sb=cb.xy/cb.w*uRes; vec2 d=sb-sa; float l=length(d); d=l>1e-4?d/l:vec2(1.,0.);
  vec4 c=position.x<.5?ca:cb; float w=uWidth*.5+1.; c.xy+=vec2(-d.y,d.x)*position.y*2.*w/uRes*c.w; gl_Position=c;
  vA=position.x<.5?aA.w:aB.w; vE=position.y*w;
  #include <logdepthbuf_vertex>
}`;
export const LINE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor; uniform float uOpacity,uWidth; varying float vA,vE;
void main(){
  #include <logdepthbuf_fragment>
  float e=1.-smoothstep(uWidth*.5-.45,uWidth*.5+.75,abs(vE)); float a=vA*uOpacity*e; if(a<.002) discard; gl_FragColor=vec4(uColor*a,a); }`;
