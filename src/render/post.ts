import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** HDR pipeline: MSAA scene -> bloom -> lens glare, ACES tone map, grain */
export class Post {
  composer: EffectComposer; bloom: UnrealBloomPass; final: ShaderPass;
  constructor(private gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, samples = 4) {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }); this.composer = new EffectComposer(gl, rt);
    this.composer.addPass(new RenderPass(scene, camera)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.72, 1.0); this.composer.addPass(this.bloom);
    this.final = new ShaderPass(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector3(0, 0, -1) }, uSunPx: { value: 0 }, uVis: { value: 0 }, uAsp: { value: 1 }, uH: { value: 1000 }, uExp: { value: 1 }, uT: { value: 0 }, uFade: { value: 0 }, uFlare: { value: 1 }, uTint: { value: new THREE.Color('#ffd9a6') } },
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */ `
      varying vec2 vU; uniform sampler2D tDiffuse; uniform vec3 uSun,uTint; uniform float uSunPx,uVis,uAsp,uH,uExp,uT,uFade,uFlare;
      vec3 aces(vec3 c){ const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=A*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(B*c,0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      float disc(vec2 p,vec2 c,float r,float s){ return smoothstep(r,r-s,length(p-c)); }
      void main(){
        vec4 src=texture2D(tDiffuse,vU); vec3 c=min(src.rgb,vec3(80.)); if(!(c.r+c.g+c.b>=0.)) c=vec3(0.);
        if(uVis>.001&&uSun.z>0.){ vec2 p=(vU-.5)*vec2(uAsp,1.),s=(uSun.xy-.5)*vec2(uAsp,1.),d=p-s; float r=length(d),px=r*uH; float big=smoothstep(8.,120.,uSunPx); float k=uVis*(1.-big)*uFlare;
          float core=exp(-px*px/(22.+uSunPx*uSunPx*2.2))*5.; float halo=.0105/(r*r*6.+.011)*.18+exp(-r*9.)*.16;
          float an=atan(d.y,d.x); float sp=0.; for(int i=0;i<3;i++){ float a=an+float(i)*1.0472+.26; float q=abs(sin(a))*r*uH; sp+=exp(-q*q/(1.6+r*uH*.012))+exp(-q/(2.5+r*uH*.02))*.16; } sp*=exp(-r*9.)*.62; float st=pow(abs(sin(an*9.+1.3))*abs(sin(an*23.+uT*.01)),3.)*exp(-r*13.)*.32;
          float edge=smoothstep(.72,.2,length((uSun.xy-.5)));
          c+=uTint*(core+halo+sp+st)*k; vec2 ax=-s; vec3 g=vec3(0.);
          g+=vec3(.25,.55,1.)*disc(p,s+ax*.62,.028,.03)*.030; g+=vec3(1.,.55,.25)*disc(p,s+ax*.86,.012,.012)*.06; g+=vec3(.4,1.,.7)*disc(p,s+ax*1.42,.05,.02)*.018; g+=vec3(.8,.45,1.)*disc(p,s+ax*1.75,.085,.012)*.012; g+=vec3(1.,.75,.4)*(disc(p,s+ax*2.15,.15,.02)-disc(p,s+ax*2.15,.135,.03))*.016;
          c+=g*k*edge; c+=uTint*k*.0035; }
        c*=uExp; float v=length((vU-.5)*vec2(uAsp/1.6,1.)); c*=1.-.28*smoothstep(.35,1.05,v);
        c=aces(c*1.18); c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
        c+=(h(gl_FragCoord.xy+fract(uT)*61.)-.5)*.011; gl_FragColor=vec4(c*uFade,1.);
      }` }));
    this.final.material.toneMapped = false; this.composer.addPass(this.final);
  }
  setSize(w: number, h: number, pr: number) { this.gl.setPixelRatio(pr); this.gl.setSize(w, h, false); this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.final.uniforms.uAsp.value = w / h; this.final.uniforms.uH.value = h; }
  render() { this.composer.render(); }
}
