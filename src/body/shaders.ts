export const VERT = `
attribute float aHeat;attribute float aSel;
varying vec3 vN;varying vec3 vP;varying vec3 vV;varying float vHeat;varying float vSel;
void main(){vN=normalize(normalMatrix*normal);vP=position;vHeat=aHeat;vSel=aSel;vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`;

export const HALO_VERT = `
attribute float aHeat;attribute float aSel;
varying vec3 vN;varying vec3 vP;varying vec3 vV;varying float vHeat;varying float vSel;
void main(){vN=normalize(normalMatrix*normal);vP=position;vHeat=aHeat;vSel=aSel;float g=clamp(abs(aHeat),0.,1.)+aSel;vec3 p=position+normal*(.012+.03*g);vec4 mv=modelViewMatrix*vec4(p,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`;

const COMMON = `
precision highp float;varying vec3 vN;varying vec3 vP;varying vec3 vV;varying float vHeat;varying float vSel;
uniform float uMode;uniform float uTime;uniform float uPulse;uniform float uScan;uniform vec3 uGlow;uniform vec3 uCool;uniform vec3 uSelC;uniform vec3 uLine;`;

export const FILL_FRAG = COMMON + `
void main(){
 vec3 n=normalize(vN);vec3 v=normalize(vV);float facing=max(dot(n,v),0.);float fr=pow(1.-facing,2.2);
 vec3 L=normalize(vec3(-.5,.8,.7));float dif=max(dot(n,L),0.);float sp=pow(max(dot(reflect(-L,n),v),0.),48.);
 vec3 rv=reflect(-v,n);float env=smoothstep(-.2,.9,rv.y);
 float ha=clamp(abs(vHeat),0.,1.);vec3 hc=vHeat>0.?uGlow:uCool;vec3 hot=mix(hc,vec3(1.),ha*ha*.45);
 float sel=clamp(vSel,0.,1.)*(.7+.3*uPulse);
 float sc=exp(-abs(vP.y-uScan)*60.);
 vec3 col;float a;
 if(uMode<1.5){
  vec3 base=vec3(.93,.95,.98);
  col=base*(.60+.40*dif)+fr*vec3(.6,.72,.85)*.45+vec3(1.)*sp*.3+env*.06;
  col=mix(col,hc,ha*.72)+vec3(1.)*ha*ha*.12;
  col=mix(col,uSelC,sel*.55);
  col=mix(col,vec3(.1,.7,.85),sc*.8);a=.97;
 }else{
  col=vec3(.075,.06,.10)*(.35+.65*dif)+fr*vec3(.45,.32,.18)*.55+vec3(1.,.85,.6)*sp*.45+vec3(.3,.22,.35)*env*.10;
  col+=hot*(ha*.30+ha*ha*.40);
  col+=uSelC*sel*.30;a=1.;
 }
 gl_FragColor=vec4(col,min(a,1.));}`;

export const LINE_FRAG = COMMON + `
void main(){
 float facing=dot(normalize(vN),normalize(vV));float f=smoothstep(-.25,.45,facing);
 float ha=clamp(abs(vHeat),0.,1.);vec3 hc=vHeat>0.?uGlow:uCool;vec3 hot=mix(hc,vec3(1.),ha*ha*.55);
 float sel=clamp(vSel,0.,1.)*(.7+.3*uPulse);
 vec3 col;float a;
 if(uMode<1.5){col=mix(uLine,hc,ha*.85);col=mix(col,uSelC,sel*.9);a=.10+.32*f+ha*.35+sel*.5;}
 else{col=uLine*(.22+.45*f)+hot*ha*.9+uSelC*sel;a=.10+.42*f+ha*.4+sel*.5;}
 gl_FragColor=vec4(col,min(a,1.));}`;

export const HALO_FRAG = COMMON + `
void main(){float ha=clamp(abs(vHeat),0.,1.);vec3 hc=vHeat>0.?uGlow:uCool;float sel=clamp(vSel,0.,1.)*(.7+.3*uPulse);
 vec3 c;float a;
 if(uMode<1.5){c=mix(vec3(1.),mix(hc,uSelC,clamp(sel,0.,1.)),.6);a=ha*.28+sel*.4;}
 else{float k=.55;c=hc*ha*k+uSelC*sel*k*.9;a=(ha+sel)*k;}
 if(a<.01)discard;gl_FragColor=vec4(c,min(a,1.));}`;

export const RING_VERT = `attribute float aT;attribute float aRing;varying float vT;varying float vRing;void main(){vT=aT;vRing=aRing;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
export const RING_FRAG = `
precision highp float;varying float vT;varying float vRing;uniform float uMode;uniform float uSelRing;uniform float uHovRing;uniform vec3 uLine;uniform vec3 uSelC;uniform float uPulse;
void main(){float dash=step(.42,fract(vT*36.));float on=abs(vRing-uSelRing)<.5?1.:0.;float hov=abs(vRing-uHovRing)<.5?1.:0.;
 float base=uMode<1.5?.55:.42;if(vRing>50.)base*=.6;
 vec3 col=mix(uLine,uSelC,max(on,hov*.7));float a=mix(base*dash,.95,on)+hov*.3;if(on>.5)a*=(.8+.2*uPulse);
 gl_FragColor=vec4(col,min(a,1.));}`;

export const MODES = {
  light: { mode: 1, glow: [0.91, 0.33, 0.23], cool: [0.04, 0.62, 0.75], line: [0.33, 0.39, 0.50], sel: [0.03, 0.50, 0.62] },
  dark: { mode: 2, glow: [0.91, 0.64, 0.24], cool: [0.54, 0.36, 0.96], line: [0.85, 0.64, 0.30], sel: [1, 0.88, 0.55] },
} as const;

export const GHOST_VERT = `varying vec3 vN;varying vec3 vV;void main(){vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`;
export const GHOST_FILL_FRAG = `precision highp float;varying vec3 vN;varying vec3 vV;uniform vec3 uGhostC;uniform float uGhostA;
void main(){float facing=max(dot(normalize(vN),normalize(vV)),0.);float fr=pow(1.-facing,2.);gl_FragColor=vec4(uGhostC,(0.05+0.35*fr)*uGhostA);}`;
export const GHOST_LINE_FRAG = `precision highp float;varying vec3 vN;varying vec3 vV;uniform vec3 uGhostC;uniform float uGhostA;
void main(){float facing=dot(normalize(vN),normalize(vV));float f=smoothstep(-.2,.5,facing);gl_FragColor=vec4(uGhostC,(0.08+0.32*f)*uGhostA);}`;
export const GHOST_COLORS = { light: [0.12, 0.42, 0.52], dark: [0.54, 0.36, 0.96] } as const;
