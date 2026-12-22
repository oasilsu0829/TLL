/* T/L/L Glass Engine
   One shared WebGL canvas. Pipeline per frame:
     1 Background Sampling  env (artwork warp, 1/8 res) -> Kawase blur -> scene backdrop RT (env + stage + sprites)
                            -> backdrop blur pyramid (1/2, 1/4) for scattering
     2..10 Glass pass       SDF -> height field -> normal -> refraction -> dispersion -> fresnel -> specular
                            -> scattering -> tint/absorption -> composite (+ contact shadow)
   DOM elements declare glass with data attributes; the engine reads their rects every rendered frame.
   Shader colour convention: textures hold sqrt(linear) ("gamma 2"); shaders decode c*c, encode sqrt. */
(function (G) {
'use strict';
const NS = 10;                       // max glass shapes
const LAYERS = ['refraction', 'dispersion', 'fresnel', 'specular', 'scattering', 'tint', 'thickness', 'shadow'];
const DEBUG = ['none', 'sdf', 'normal', 'refraction', 'fresnel', 'thickness'];
const PARAMS = [ // [key, label, min, max, step]
  ['ior', 'Refractive index', 1.0, 2.0, .01],
  ['thickness', 'Glass thickness (px)', 2, 60, 1],
  ['curvature', 'Surface curvature', 1.2, 6, .05],
  ['refraction', 'Refraction strength', 0, 2.5, .01],
  ['falloff', 'Refraction falloff (toward center)', 0, 3, .01],
  ['edge', 'Edge width (px)', 4, 60, 1],
  ['transmission', 'Transmission', 0, 1, .01],
  ['roughness', 'Roughness', 0, 1, .01],
  ['blur', 'Backdrop blur', 0, 1, .01],
  ['saturation', 'Saturation', 0, 2, .01],
  ['fresnel', 'Fresnel reflection', 0, 2, .01],
  ['specular', 'Specular strength', 0, 2.5, .01],
  ['specWidth', 'Specular width', 0, 1, .01],
  ['dispersion', 'Chromatic aberration', 0, 2, .01],
  ['tintAmt', 'Tint', 0, 1, .01],
  ['scatter', 'Internal scattering', 0, 1, .01],
  ['shadow', 'Shadow strength', 0, 1.5, .01]
];
const GLOBALS = [
  ['lightAz', 'Light direction (azimuth, deg)', -180, 180, 1],
  ['lightEl', 'Light height (elevation, deg)', 5, 85, 1],
  ['elasticity', 'Interaction springiness', 50, 900, 1],
  ['damping', 'Motion damping', 4, 60, .5]
];
const PRESETS = {"crystal": {"ior": 1.52, "thickness": 2, "curvature": 1.6, "refraction": 1, "falloff": 0.2, "edge": 16, "transmission": 0.985, "roughness": 0.02, "blur": 0, "saturation": 1.1, "fresnel": 1, "specular": 1.15, "specWidth": 0.22, "dispersion": 0.7, "tintAmt": 0.02, "tintEnv": 0, "tint": "#ffffff", "scatter": 0.03, "shadow": 0.5}, "liquid": {"ior": 1.46, "thickness": 2, "curvature": 1.2, "refraction": 2.5, "falloff": 2.26, "edge": 40, "transmission": 0.93, "roughness": 0.16, "blur": 0.28, "saturation": 2, "fresnel": 0.75, "specular": 0.86, "specWidth": 0.42, "dispersion": 0.59, "tintAmt": 0.07, "tintEnv": 1, "tint": "#ffffff", "scatter": 0.8, "shadow": 0.6}, "satin": {"ior": 1.22, "thickness": 2, "curvature": 2.8, "refraction": 0.75, "falloff": 0.5, "edge": 16, "transmission": 0.79, "roughness": 0.38, "blur": 0.48, "saturation": 2, "fresnel": 0.42, "specular": 0.45, "specWidth": 0.6, "dispersion": 0.88, "tintAmt": 0.13, "tintEnv": 1, "tint": "#ffffff", "scatter": 0.42, "shadow": 0.55}};
const GLOBAL_DEF = { lightAz: 20, lightEl: 5, elasticity: 380, damping: 31.5 };
const TIERS = ['fallback', 'balanced', 'high', 'ultra'];
const TIER = { // dpr cap, backdrop scale, shader quality
  ultra: { dpr: 2, bd: 1, q: 3 }, high: { dpr: 1.6, bd: 1, q: 2 }, balanced: { dpr: 1.25, bd: .8, q: 1 }, fallback: { dpr: 1, bd: 1, q: 0 } };

/* ---------------- shaders ---------------- */
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const NOISE = `float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p*=2.03;a*=.5;}return s;}`;
// 1a environment: artwork, three rotating layers, domain warp (Apple Music style)
const ENV = `precision highp float;uniform sampler2D A0,A1;uniform vec2 R;uniform float T,M,K;${NOISE}
vec3 lay(vec2 uv,float ang,float sc,vec2 o){vec2 p=uv-.5;p.x*=R.x/R.y;float c=cos(ang),s=sin(ang);p=mat2(c,-s,s,c)*p;p=p/sc+.5+o;
 return mix(texture2D(A0,p,2.5).rgb,texture2D(A1,p,2.5).rgb,M);}
void main(){vec2 uv=gl_FragCoord.xy/R;float t=T;
 vec2 w=vec2(fbm(uv*1.6+vec2(t*.05,-t*.04)),fbm(uv*1.6+vec2(-t*.045,t*.05)+7.3))-.5;uv+=w*(.45+K*.4);
 vec3 a=lay(uv,t*.05,1.2+K*.18,vec2(.08*sin(t*.07),.06*cos(t*.09)));
 vec3 b=lay(uv,-t*.04+2.1,.8,vec2(.2*cos(t*.05),.15*sin(t*.06)));
 vec3 c=lay(uv,t*.03+4.2,.55,vec2(.25*sin(t*.04+1.),.22*cos(t*.035)));
 gl_FragColor=vec4(a*.5+b*.3+c*.2,1.);}`;
// generic Kawase blur / downsample
const KAW = `precision highp float;uniform sampler2D S;uniform vec2 px,O;uniform float o;
void main(){vec2 uv=gl_FragCoord.xy*O;vec2 d=(o+.5)*px;
 gl_FragColor=(texture2D(S,uv+vec2(-d.x,-d.y))+texture2D(S,uv+vec2(d.x,-d.y))+texture2D(S,uv+vec2(-d.x,d.y))+texture2D(S,uv+d))*.25;}`;
// 1b scene backdrop: env (saturated) + black stage + sprite crossfade
const SCENE = `precision highp float;
uniform sampler2D EV,T0,T1;uniform vec2 R;uniform float D,LT,TM,SRR,SAT,BG;uniform vec4 SR,TR;uniform vec3 AC;
float sdRB(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 p=gl_FragCoord.xy;
 vec3 c=texture2D(EV,p/R).rgb;float bl=dot(c,vec3(.2126,.7152,.0722));c=clamp(mix(vec3(bl),c,SAT),0.,1.);c*=mix(1.08,1.04,LT);
 // room: near-black, the album colour only as a faint blurred wash (BG = its opacity; 1 = the old vivid room)
 c=mix(vec3(.034,.036,.042)+c*BG,c,step(.999,BG));c*=c;
 if(SR.z>0.){
  float ds=sdRB(p-SR.xy,SR.zw,SRR);
  c*=1.-.32*exp(-max(sdRB(p-SR.xy+vec2(0.,14.*D),SR.zw,SRR),0.)/(34.*D))*(1.-LT*.4);
  if(ds<1.*D){
   vec2 q=vec2((p.x-SR.x)/SR.z,(p.y-(SR.y-SR.w))/(2.*SR.w));
   vec3 st=vec3(.010,.010,.013)+AC*.012;float wdt=.22+.62*(1.-q.y);
   st+=mix(vec3(1.,.96,.9),AC/max(max(AC.r,AC.g),max(AC.b,.02)),.55)*smoothstep(wdt,wdt*.35,abs(q.x-.02))*(.012+.05*(1.-q.y))*smoothstep(0.,.25,q.y);
   st+=AC*.09*exp(-pow(q.x/.75,2.)-pow((q.y-.2)/.2,2.));
   st*=1.-.5*smoothstep(.55,1.,length(q*vec2(.9,1.3)-vec2(0.,.62)));
   vec2 u=(p-TR.xy)/TR.zw;
   if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){vec4 t=mix(texture2D(T0,u),texture2D(T1,u),TM);t*=smoothstep(1.,.93,u.y);
    float a=t.a;vec3 rgb=a>.002?t.rgb/a:vec3(0.);st=st*(1.-a)+rgb*rgb*a;}
   st+=vec3(.05)*(1.-smoothstep(0.,1.4*D,-ds));
   c=mix(st,c,smoothstep(-.8*D,.8*D,ds));}
 }
 c=sqrt(c)+(hs(p)-.5)/255.;gl_FragColor=vec4(c,1.);}`;
// 2..10 glass
function GLASS(q) { return `precision highp float;
#define Q ${q}
#define NS ${NS}
uniform sampler2D BD,B1,B2,B3,EV;uniform vec2 R;uniform float D,T,LT;uniform int N;
uniform vec4 G0[NS],G1[NS],P0[NS],P1[NS],P2[NS],P3[NS],P4[NS],IA[NS];
uniform vec3 L,ENV1,ENV2;uniform float LY[8];uniform float DBG;
float sdRB(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float sdSq(vec2 p,vec2 b){vec2 q=abs(p)/b;float v=pow(pow(q.x,4.)+pow(q.y,4.),.25);return (v-1.)*min(b.x,b.y)*.86;}
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 dec(vec3 c){return c*c;}
float shp(vec4 g,vec4 g1,vec2 p){vec2 q=p-g.xy;
 if(g1.y<.5)return sdRB(q,g.zw,min(g1.x,min(g.z,g.w)));
 if(g1.y<1.5)return sdRB(q,g.zw,min(g.z,g.w));
 if(g1.y<2.5)return length(q)-min(g.z,g.w);
 return sdSq(q,g.zw);}
// SDF layer: smooth union of glass bodies, separate min for bumps (selection lenses riding on a body)
void fieldD(vec2 p,out float d,out float db){d=1e5;db=1e5;
 for(int i=0;i<NS;i++){if(i>=N)break;float di=shp(G0[i],G1[i],p);
  if(G1[i].z>.5){db=min(db,di);continue;}
  float k=G1[i].w*D;float h=clamp(.5+.5*(d-di)/k,0.,1.);d=mix(d,di,h)-k*h*(1.-h);}}
void field(vec2 p,out float d,out float db,out vec4 a,out vec4 b,out vec4 c,out vec4 e,out vec4 f,out vec4 ia){
 d=1e5;db=1e5;a=vec4(0.);b=a;c=a;e=a;f=a;ia=a;
 for(int i=0;i<NS;i++){if(i>=N)break;float di=shp(G0[i],G1[i],p);
  if(G1[i].z>.5){db=min(db,di);continue;}
  float k=G1[i].w*D;float h=clamp(.5+.5*(d-di)/k,0.,1.);d=mix(d,di,h)-k*h*(1.-h);
  a=mix(a,P0[i],h);b=mix(b,P1[i],h);c=mix(c,P2[i],h);e=mix(e,P3[i],h);f=mix(f,P4[i],h);ia=mix(ia,IA[i],h);}}
// height field: profile h(x)=th*(1-(1-x)^k)^(1/k), x = depth into the bezel / edge width
float prof(float x,float k){return pow(max(1.-pow(1.-x,k),0.),1./k);}
float height(vec2 p,vec4 a){float d,db;fieldD(p,d,db);
 float w=a.w*D,th=a.y*D,k=a.z;float h=th*prof(clamp(-d/w,0.,1.),k);
 if(db<0.&&d<0.)h+=th*.42*prof(clamp(-db/(w*.7),0.,1.),k);
 return h;}
vec3 S0(vec2 uv){return dec(texture2D(BD,clamp(uv,0.,1.)).rgb);}
vec3 SB(vec2 uv,float bl){uv=clamp(uv,0.,1.);vec3 s1=dec(texture2D(B1,uv).rgb),s2=dec(texture2D(B2,uv).rgb),s3=dec(texture2D(B3,uv).rgb);return bl<.5?mix(s1,s2,bl*2.):mix(s2,s3,bl*2.-1.);}
vec3 back(vec2 uv,float rough){vec3 s=S0(uv);if(rough<.01)return s;return mix(s,SB(uv,rough),smoothstep(0.,.45,rough));}
void main(){
 vec2 p=gl_FragCoord.xy,uv=p/R;
 float d,db;vec4 a,b,c,e,f,ia;field(p,d,db,a,b,c,e,f,ia);
 vec3 bd=S0(uv);
 // contact + ambient shadow outside the glass
 if(d>.8*D){float sh=0.;
  if(LY[7]>.5&&d<90.*D){float d1,d2,x;fieldD(p+vec2(0.,10.*D),d1,x);fieldD(p+vec2(0.,2.*D),d2,x);
   sh=(exp(-max(d1,0.)/(26.*D))*.2+exp(-max(d2,0.)/(4.*D))*.08)*e.w*(1.-LT*.45);}
  vec3 o=bd*(1.-sh);gl_FragColor=vec4(sqrt(o)+(hs(p+T)-.5)/255.,1.);return;}
 // material
 float ior=a.x,th=a.y*D,k=a.z,w=a.w*D;
 float refr=b.x,fall=b.y,disp=b.z,trans=b.w;
 float rough=c.x,blur=c.y,sat=c.z,scat=c.w;
 float fres=e.x,spI=e.y,spW=e.z;
 vec3 tint=f.rgb;float tAmt=f.a;
 // surface + normal
 float h=height(p,a);float ep=D;
 vec2 gr=vec2(height(p+vec2(ep,0.),a)-height(p-vec2(ep,0.),a),height(p+vec2(0.,ep),a)-height(p-vec2(0.,ep),a))/(2.*ep);
 vec3 Nn=normalize(vec3(-gr,1.));
 float x=clamp(-d/w,0.,1.);float edge=1.-x;
 vec3 I=vec3(0.,0.,-1.),V=vec3(0.,0.,1.);
 // refraction: Snell through the curved top face, travel through local thickness + air gap to the backdrop
 float gap=th*.6;
 vec3 Tg=refract(I,Nn,1./ior);
 vec2 lat=Tg.xy/max(-Tg.z,.2)*(h+gap)*refr*pow(edge,fall*.5+.0001);
 if(LY[0]<.5)lat=vec2(0.);
 float cosT=clamp(Nn.z,0.,1.);
 float F0=pow((1.-ior)/(1.+ior),2.);float F=F0+(1.-F0)*pow(1.-cosT,5.);
 if(DBG>.5){vec3 o;
  if(DBG<1.5){float v=-d/D;o=mix(vec3(.1,.3,.9),vec3(.95,.5,.1),fract(v/12.))*(.5+.5*smoothstep(0.,2.,abs(fract(v/12.)-.5)*24.));}
  else if(DBG<2.5)o=Nn*.5+.5;
  else if(DBG<3.5){vec2 v=lat/(12.*D);o=vec3(.5+v.x,.5+v.y,.5+length(v)*.5);}
  else if(DBG<4.5)o=vec3(F*fres*4.);
  else o=vec3(h/(th*1.42));
  o=mix(bd,o,1.-smoothstep(-.8,.8,d/D));gl_FragColor=vec4(sqrt(clamp(o,0.,1.)),1.);return;}
 // scattering: roughness = how diffuse the transmitted light is; blur = how far it spreads; centre scatters more than rim
 float sc=LY[4]>.5?clamp(rough*.6+scat*mix(1.,.55,edge)+blur*.5,0.,1.):0.;
 vec3 col;
 vec2 o=lat/R;
 if(LY[1]>.5&&disp>.001){
  // dispersion: per-channel IOR (Cauchy-like spread), only meaningful where the surface is curved
  float s=.018*disp;
  vec3 Tr=refract(I,Nn,1./(ior*(1.-s))),Tb=refract(I,Nn,1./(ior*(1.+s)));
  float sc2=(h+gap)*refr*pow(edge,fall*.5+.0001)*(LY[0]>.5?1.:0.);
  vec2 lr=Tr.xy/max(-Tr.z,.2)*sc2/R,lb=Tb.xy/max(-Tb.z,.2)*sc2/R;
  #if Q>=3
  // three taps per channel spread along the dispersion line: a smooth spectral smear, not a hard RGB split
  col=vec3(0.);for(int j=0;j<3;j++){float t=(float(j)+.5)/3.;
   col+=vec3(back(uv+mix(o,lr,.4+.6*t),sc).r,back(uv+o+(lr-lb)*(t-.5)*.25,sc).g,back(uv+mix(o,lb,.4+.6*t),sc).b);}
  col/=3.;
  #else
  col=vec3(back(uv+lr,sc).r,back(uv+o,sc).g,back(uv+lb,sc).b);
  #endif
 }else col=back(uv+o,sc);
 #if Q>=2
 if(sc>.05){ // a few jittered taps on the blurred pyramid to keep satin smooth without a full blur pass
  vec3 acc=vec3(0.);float r=(6.+blur*22.)*D;
  #if Q>=3
  for(int j=0;j<6;j++){float an=float(j)*2.39996+hs(p)*6.283;acc+=SB(uv+o+vec2(cos(an),sin(an))*r*sqrt((float(j)+.5)/6.)/R,blur);}col=mix(col,acc/6.,sc*.8);
  #else
  for(int j=0;j<2;j++){float an=float(j)*3.14159+hs(p)*6.283;acc+=SB(uv+o+vec2(cos(an),sin(an))*r*.6/R,blur);}col=mix(col,acc/2.,sc*.8);
  #endif
 }
 #endif
 // saturation of the transmitted light (keeps scattered colour from going grey)
 float lu=dot(col,vec3(.2126,.7152,.0722));col=max(mix(vec3(lu),col,sat),0.);
 // tint + absorption: Beer-Lambert through local thickness, plus a body colour that replaces transmission
 if(LY[5]>.5){vec3 ab=exp(-(1.-tint)*tAmt*3.*(h/max(th,1.)));col*=mix(vec3(1.),ab,.9);
  vec3 body=tint*mix(.16,.92,LT)*(.6+.8*lu);col=mix(body,col,trans);}
 // optical thickness: light entering on the lit side condenses along the opposite rim (internal reflection)
 vec2 n2=normalize(-gr+1e-5);
 if(LY[6]>.5){float band=smoothstep(.35,.75,edge)*smoothstep(1.,.86,edge);
  float caus=band*max(dot(-n2,normalize(L.xy+1e-5)),0.)*(th/(22.*D));
  col+=caus*.08*mix(ENV1,vec3(1.),.6)*(1.-LT*.5);
  col*=1.-.07*smoothstep(.15,.9,edge)*(1.-abs(dot(n2,normalize(L.xy+1e-5))));}
 // fresnel reflection of the environment (reflected direction looks into the blurred album environment)
 vec3 Rf=reflect(I,Nn);
 vec3 envR=dec(texture2D(EV,clamp(uv+Rf.xy*.35,0.,1.)).rgb);
 vec3 sky=mix(envR,mix(ENV2,vec3(1.),mix(.2,.5,LT)),.3+.25*Rf.z);
 float Fx=clamp(F*fres*(1.+rough*.3),0.,1.);
 if(LY[2]>.5)col=mix(col,sky,Fx);
 // specular: two lobes from the key light + a weaker back light; hover tilts the key light a little
 if(LY[3]>.5){vec3 Lk=normalize(L+vec3(ia.w*(ia.xy*D-p)/(160.*D)*.35,0.));
  vec3 Hh=normalize(Lk+V);float sh=mix(900.,40.,spW)*(1.-rough*.7);
  float s1=pow(max(dot(Nn,Hh),0.),sh),s2=pow(max(dot(Nn,Hh),0.),sh*.12)*.18;
  vec3 Lb=normalize(vec3(-Lk.xy,Lk.z*.6));float s3=pow(max(dot(Nn,normalize(Lb+V)),0.),sh*.5)*.35;
  float loc=dot(col,vec3(.2126,.7152,.0722));
  vec3 sc3=mix(vec3(1.),mix(ENV1,vec3(1.),.7),.35);
  col+=sc3*(s1+s2+s3)*spI*mix(1.,.5,loc);}
 float cov=1.-smoothstep(-.8,.8,d/D);
 vec3 o2=mix(bd,max(col,0.),cov);
 gl_FragColor=vec4(sqrt(o2)+(hs(p+T)-.5)/255.,1.);}`; }
// A/B: the previous (v3) glass shader, fed from the same backdrop so only the material differs
const LEGACY = `precision highp float;
#define NS ${NS}
uniform sampler2D BD;uniform vec2 R;uniform float D,T,LT;uniform int N;uniform vec4 G0[NS],G1[NS],P2[NS];uniform vec2 LP;
float sdRB(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 bg(vec2 p){vec3 c=texture2D(BD,clamp(p/R,0.,1.)).rgb;return c*c;}
float field(vec2 p,out float fr){float d=1e5;fr=0.;float k=18.*D;
 for(int i=0;i<NS;i++){if(i>=N)break;if(G1[i].z>.5)continue;float di=sdRB(p-G0[i].xy,G0[i].zw,min(G1[i].x,min(G0[i].z,G0[i].w)));
  float hh=clamp(.5+.5*(d-di)/k,0.,1.);d=mix(d,di,hh)-k*hh*(1.-hh);fr=mix(fr,P2[i].y,hh);}return d;}
float fd(vec2 p){float a;return field(p,a);}
void main(){vec2 p=gl_FragCoord.xy;float fr;float d=field(p,fr);vec3 col=bg(p);
 float sh=exp(-max(fd(p+vec2(0.,10.*D)),0.)/(26.*D))*.2+exp(-max(fd(p+vec2(0.,2.*D)),0.)/(4.*D))*.08;
 col*=1.-sh*smoothstep(-1.,1.,d)*(1.-LT*.5);
 if(d<1.5*D){float e=D;vec2 nrm=normalize(vec2(fd(p+vec2(e,0.))-fd(p-vec2(e,0.)),fd(p+vec2(0.,e))-fd(p-vec2(0.,e)))+1e-6);
  float bez=16.*D;float s=1.-clamp(-d/bez,0.,1.);float bend=1.-sqrt(max(1.-s*s,0.));vec2 o=nrm*bend*bez*1.6;float fz=fr*16.*D;vec3 g;
  if(fz<.5)g=vec3(bg(p+o*1.07).r,bg(p+o).g,bg(p+o*.93).b);
  else{g=vec3(0.);for(int k=0;k<14;k++){float a=float(k)*2.39996+hs(p)*6.283;float r=sqrt((float(k)+.5)/14.)*fz;vec2 q=p+o+vec2(cos(a),sin(a))*r;g+=vec3(bg(q+o*.07).r,bg(q).g,bg(q-o*.07).b);}g/=14.;}
  float lum=dot(g,vec3(.2126,.7152,.0722));g=mix(g,mix(vec3(0.),vec3(1.),LT),fr*mix(.10,.35,LT));g+=mix(.016,.006,smoothstep(.05,.5,lum))*(1.-LT);g=mix(vec3(lum),g,1.1);
  vec2 Lv=normalize(LP-p);float ndl=dot(nrm,Lv);float rim=1.-smoothstep(0.,1.6*D,-d);float band=pow(s,2.2);
  float spec=pow(max(ndl,0.),4.)*(rim*.85+band*.36)+pow(max(-ndl,0.),5.)*(rim*.42+band*.14);g+=vec3(spec)*(.7+.3*lum)*(1.-LT*.35);g+=rim*.09;g*=1.-.09*band*(1.-abs(ndl));
  col=mix(col,max(g,0.),1.-smoothstep(-.8,.8,d/D));}
 gl_FragColor=vec4(sqrt(col)+(hs(p+T)-.5)/255.,1.);}`;

/* ---------------- helpers ---------------- */
const hex3 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin3 = (h) => hex3(h).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

function create(canvas, opt = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  const E = {
    ok: !!gl, gl, canvas, layers: Object.fromEntries(LAYERS.map((k) => [k, true])), debug: 'none', variant: 'B',
    materials: JSON.parse(JSON.stringify(PRESETS)), globals: { ...GLOBAL_DEF },
    quality: 'auto', tier: 'ultra', stats: { fps: 0, ms: 0, cpu: 0, tier: 'ultra', drawn: 0 },
    onTier: opt.onTier || null, PARAMS, GLOBALS, LAYERS, DEBUG, PRESETS, TIERS
  };
  const shapes = []; // {el, mat, type, bump, k, press, vp, hx, hy, hover, ...}
  if (!gl) { document.documentElement.classList.add('glass-fallback'); E.tier = 'fallback'; }

  /* ---- programs ---- */
  const progs = {};
  function compile(src) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, src));
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const inf = gl.getActiveUniform(p, i); const nm = inf.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, inf.name); }
    return { p, u };
  }
  const glassProg = (q) => progs['g' + q] || (progs['g' + q] = compile(GLASS(q)));
  /* ---- textures / targets ---- */
  function tex(mip) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    const wr = mip ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    return t;
  }
  function rt() { const t = tex(false), f = gl.createFramebuffer(); return { t, f, w: 0, h: 0 }; }
  function size(r, w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (r.w === w && r.h === h) return;
    r.w = w; r.h = h; gl.bindTexture(gl.TEXTURE_2D, r.t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, r.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  let envA, envB, bd, b1, b2, b2b, b3, b3b, art = [], spr = [];
  if (gl) {
    progs.env = compile(ENV); progs.kaw = compile(KAW); progs.scene = compile(SCENE); progs.legacy = compile(LEGACY);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    envA = rt(); envB = rt(); bd = rt(); b1 = rt(); b2 = rt(); b2b = rt(); b3 = rt(); b3b = rt();
    glassProg(3);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); E.lost = true; });
  }
  function upload(t, img, mip, premul) {
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!premul);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); dirty = 2;
  }
  const load = (src) => new Promise((ok) => { const im = new Image(); if (/^https?:/.test(src)) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });

  /* ---- environment state ---- */
  const env = { a: 0, b: 0, m: 1, mt: -1e9, s: 0, sb: 0, sm: 1, smt: -1e9, t: 20, spd: 1, kick: 0, kickT: 0, playing: true, calm: false,
    c1: [1, 1, 1], c2: [1, 1, 1], c1t: [1, 1, 1], c2t: [1, 1, 1], acc: [.5, .7, .9], acct: [.5, .7, .9], lt: 0, ltt: 0, stage: null, spriteRect: null, sat: 1.75 };
  E.bg = .14; // room wash opacity (design 2026-12-12: near-black + 10-15% album colour); 1 = vivid
  E.addArtwork = async (src) => { const i = art.length; art.push(gl ? tex(true) : null); const im = await load(src); if (im && gl) upload(art[i], im, true); return i; };
  E.addSprite = async (src) => { const i = spr.length; spr.push({ t: gl ? tex(false) : null, ar: 1 }); const im = await load(src); if (im) { spr[i].ar = im.naturalHeight / im.naturalWidth; if (gl) upload(spr[i].t, im, false, true); } return i; };
  // replace the picture in an existing artwork slot (the app reuses a few slots instead of growing forever)
  E.putArtwork = async (i, src) => { while (art.length <= i) art.push(gl ? tex(true) : null); const im = await load(src); if (im && gl) upload(art[i], im, true); return !!im; };
  E.spriteAspect = (i) => (spr[i] ? spr[i].ar : 1);
  E.setArtwork = (i, instant) => { if (i === env.b && env.m >= 1) return; env.a = instant ? i : (env.m < .5 ? env.a : env.b); env.b = i; env.m = instant ? 1 : 0; env.mt = performance.now(); if (instant) env.kick = env.kickT = 0; else env.kickT = Math.max(env.kickT, .6); dirty = 2; };
  E.setSprite = (i, instant) => { env.s = instant ? i : env.sb; env.sb = i; env.sm = instant ? 1 : 0; env.smt = performance.now(); dirty = 2; };
  E.setTheme = ({ light, primary, secondary, accent }, instant) => {
    env.ltt = light ? 1 : 0; env.c1t = lin3(primary); env.c2t = lin3(secondary); env.acct = lin3(accent);
    if (instant) { env.lt = env.ltt; env.c1 = env.c1t.slice(); env.c2 = env.c2t.slice(); env.acc = env.acct.slice(); }
    dirty = 2;
  };
  E.setStage = (el) => { env.stage = el; dirty = 2; };
  E.setSpriteRect = (fn) => { env.spriteRect = fn; };
  E.setPlaying = (on) => { env.playing = !!on; dirty = 2; };
  E.setCalm = (on) => { env.calm = !!on; dirty = 2; };
  E.kick = () => { if (!env.calm) env.kickT = 1; dirty = 2; };
  E.invalidate = () => { dirty = 2; };

  /* ---- glass registration + interaction ---- */
  const TYPES = { rrect: 0, capsule: 1, circle: 2, squircle: 3 };
  E.add = (el, o = {}) => {
    const s = { el, rectOf: o.rectOf || null, clip: o.clip || null, mat: o.material || el.dataset.glass || 'satin', type: TYPES[o.shape || el.dataset.shape || 'rrect'] ?? 0, bump: !!o.bump, k: o.smooth ?? 18,
      press: 0, pv: 0, hov: 0, hx: 0, hy: 0, down: false, over: false, rect: null, x: 0, y: 0, w: 0, h: 0, vx: 0, vy: 0, vw: 0, vh: 0, init: false, follow: !!o.follow };
    shapes.push(s);
    if (!o.bump) {
      el.addEventListener('pointerdown', (e) => { s.down = true; s.hx = e.clientX; s.hy = e.clientY; dirty = 2; });
      const up = () => { s.down = false; dirty = 2; };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', () => { s.down = false; s.over = false; dirty = 2; });
      el.addEventListener('pointermove', (e) => { s.over = e.pointerType === 'mouse' || s.down; s.hx = e.clientX; s.hy = e.clientY; dirty = 2; });
    }
    dirty = 2; return s;
  };
  E.shapes = shapes;

  /* ---- sizing ---- */
  let dpr = 1, W = 0, H = 0;
  function resize() {
    const t = TIER[E.tier] || TIER.high; dpr = Math.min(devicePixelRatio || 1, t.dpr);
    W = innerWidth; H = innerHeight; const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    if (!gl) return;
    size(envA, cw / 8, ch / 8); size(envB, cw / 8, ch / 8);
    size(bd, cw * t.bd, ch * t.bd); size(b1, cw * t.bd / 2, ch * t.bd / 2); size(b2, cw * t.bd / 4, ch * t.bd / 4); size(b2b, cw * t.bd / 4, ch * t.bd / 4); size(b3, cw * t.bd / 10, ch * t.bd / 10); size(b3b, cw * t.bd / 10, ch * t.bd / 10);
    dirty = 2;
  }
  const ro = new ResizeObserver(resize); ro.observe(document.documentElement);
  addEventListener('orientationchange', () => setTimeout(resize, 200));
  if (window.visualViewport) visualViewport.addEventListener('resize', resize);

  /* ---- quality ---- */
  function setTier(t) {
    if (!gl) t = 'fallback';
    if (t === E.tier) return; E.tier = t; E.stats.tier = t;
    document.documentElement.classList.toggle('glass-fallback', t === 'fallback');
    if (t !== 'fallback') glassProg(TIER[t].q);
    resize(); if (E.onTier) E.onTier(t);
  }
  E.setQuality = (q) => { E.quality = q; if (q !== 'auto') setTier(q); else { perf.length = 0; downAt = 0; } dirty = 2; };
  const perf = []; let downAt = 0, upTried = 0;
  function adapt(dt) {
    if (E.quality !== 'auto' || !gl) return;
    perf.push(dt); if (perf.length < 90) return;
    const s = perf.slice().sort((a, b) => a - b), p90 = s[Math.floor(s.length * .9)]; perf.length = 0;
    const i = TIERS.indexOf(E.tier);
    if (p90 > 21 && i > 1) { setTier(TIERS[i - 1]); downAt = performance.now(); }
    else if (p90 < 13 && i < 3 && upTried < 2 && performance.now() - downAt > 12000) { upTried++; setTier(TIERS[i + 1]); }
  }

  /* ---- frame ---- */
  let dirty = 2, last = performance.now(), fpsN = 0, fpsT = performance.now(), running = true;
  const U = { G0: new Float32Array(NS * 4), G1: new Float32Array(NS * 4), P0: new Float32Array(NS * 4), P1: new Float32Array(NS * 4), P2: new Float32Array(NS * 4), P3: new Float32Array(NS * 4), P4: new Float32Array(NS * 4), IA: new Float32Array(NS * 4) };
  function lightDir() { const g = E.globals, az = g.lightAz * Math.PI / 180, el = g.lightEl * Math.PI / 180; return [Math.cos(az) * Math.cos(el), -Math.sin(az) * Math.cos(el), Math.sin(el)]; }
  function draw(p, fb, w, h) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  function bind(unit, t, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); if (loc) gl.uniform1i(loc, unit); }
  function kawase(src, dst, offs) { // ping-pong between two equal targets, returns the texture holding the result
    const k = progs.kaw; gl.useProgram(k.p); gl.uniform2f(k.u.px, 1 / src.w, 1 / src.h); gl.uniform2f(k.u.O, 1 / src.w, 1 / src.h);
    let a = src, b = dst; for (const o of offs) { gl.uniform1f(k.u.o, o); bind(0, a.t, k.u.S); draw(k, b.f, b.w, b.h); [a, b] = [b, a]; } return a;
  }
  function down(src, dst, o) { const k = progs.kaw; gl.useProgram(k.p); gl.uniform2f(k.u.px, 1 / src.w, 1 / src.h); gl.uniform2f(k.u.O, 1 / dst.w, 1 / dst.h); gl.uniform1f(k.u.o, o); bind(0, src.t, k.u.S); draw(k, dst.f, dst.w, dst.h); }

  function frame(now) {
    if (!running) return; requestAnimationFrame(frame);
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
    if (document.hidden || !gl || E.lost || E.paused) return;
    // springs: environment + shapes
    const g = E.globals; let moving = false;
    const lerpK = Math.min(1, dt * 2.2);
    for (const k of ['c1', 'c2', 'acc']) for (let i = 0; i < 3; i++) { const d = env[k + 't'][i] - env[k][i]; if (Math.abs(d) > 1e-4) { env[k][i] += d * lerpK; moving = true; } }
    if (Math.abs(env.ltt - env.lt) > 1e-3) { env.lt += (env.ltt - env.lt) * lerpK; moving = true; }
    env.m = Math.min(1, (now - env.mt) / (env.calm ? 300 : 1100)); env.sm = Math.min(1, (now - env.smt) / (env.calm ? 300 : 900));
    if (env.m < 1 || env.sm < 1) moving = true;
    const spdT = env.calm ? 0 : env.playing ? 1 : .3; env.spd += (spdT - env.spd) * Math.min(1, dt * 1.5);
    // kick swells in and fades out smoothly (a step in K jumps the warp and scale = the picture snaps)
    env.kickT *= Math.exp(-dt * 1.6); env.kick += (env.kickT - env.kick) * Math.min(1, dt * 3);
    const envMoving = env.spd > .004 || env.kick > .01 || env.kickT > .01 || moving;
    if (envMoving) env.t += dt * env.spd;
    for (const s of shapes) {
      let r = ((s.rectOf && s.rectOf()) || s.el).getBoundingClientRect();
      if (s.clip) { const c = s.clip.getBoundingClientRect(), l = Math.max(r.left, c.left), t = Math.max(r.top, c.top), rr = Math.min(r.right, c.right), b = Math.min(r.bottom, c.bottom);
        r = { left: l, top: t, right: rr, bottom: b, width: Math.max(0, rr - l), height: Math.max(0, b - t) }; }
      s.rect = r;
      const tx = r.left + r.width / 2, ty = r.top + r.height / 2, tw = r.width / 2, th = r.height / 2;
      if (!s.init) Object.assign(s, { x: tx, y: ty, w: tw, h: th, init: true });
      if (s.follow) { // spring-follow the DOM rect (selection lens): critically damped-ish, no rubber
        const K = g.elasticity * 1.4, Dm = Math.max(2 * Math.sqrt(K) * .92, g.damping);
        for (let r = dt; r > 1e-5; r -= 1 / 240) { const h = Math.min(1 / 240, r); for (const [p, v, t] of [['x', 'vx', tx], ['y', 'vy', ty], ['w', 'vw', tw], ['h', 'vh', th]]) { s[v] += ((t - s[p]) * K - s[v] * Dm) * h; s[p] += s[v] * h; } }
        if (Math.abs(s.vx) + Math.abs(s.vw) > .5 || Math.abs(tx - s.x) > .3) moving = true;
      } else { s.x = tx; s.y = ty; s.w = tw; s.h = th; }
      // press spring, sub-stepped so a slow frame can never blow it up; clamped to a sane range
      const tp = s.down ? 1 : 0;
      for (let r = dt; r > 1e-5; r -= 1 / 240) { const h = Math.min(1 / 240, r); s.pv += ((tp - s.press) * g.elasticity - s.pv * g.damping) * h; s.press += s.pv * h; }
      s.press = clamp(s.press, -0.25, 1.25); if (!isFinite(s.press)) { s.press = tp; s.pv = 0; }
      s.hov += ((s.over ? 1 : 0) - s.hov) * Math.min(1, dt * 6);
      if (Math.abs(s.pv) > .002 || Math.abs(tp - s.press) > .002 || Math.abs((s.over ? 1 : 0) - s.hov) > .01) moving = true;
    }
    if (!envMoving && !moving && dirty <= 0) { return; }
    dirty--;
    const t0 = performance.now();
    if (E.tier === 'fallback') renderBackdrop(true); else { renderBackdrop(false); renderGlass(); }
    E.stats.cpu = performance.now() - t0;
    fpsN++; E.stats.drawn++;
    if (now - fpsT > 500) { E.stats.fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; }
    E.stats.ms = dt * 1000; adapt(dt * 1000);
  }

  function stageRect() {
    if (!env.stage) return null; const r = env.stage.getBoundingClientRect(); if (!r.width) return null;
    const rad = parseFloat(getComputedStyle(env.stage).borderTopLeftRadius) || 0; return { r, rad };
  }
  function renderBackdrop(toScreen) {
    const cw = canvas.width, ch = canvas.height;
    // env
    const pe = progs.env; gl.useProgram(pe.p);
    bind(0, art[env.m < 1 ? env.a : env.b] || art[0], pe.u.A0); bind(1, art[env.b] || art[0], pe.u.A1);
    gl.uniform2f(pe.u.R, envA.w, envA.h); gl.uniform1f(pe.u.T, env.t); gl.uniform1f(pe.u.M, ease(env.m)); gl.uniform1f(pe.u.K, env.kick);
    draw(pe, envA.f, envA.w, envA.h);
    const ev = kawase(envA, envB, [0, 1, 2, 3, 4]);
    E._ev = ev;
    // scene
    const ps = progs.scene; gl.useProgram(ps.p);
    bind(0, ev.t, ps.u.EV);
    const sTex = spr[env.sm < 1 ? env.s : env.sb], sTex2 = spr[env.sb];
    bind(1, sTex ? sTex.t : null, ps.u.T0); bind(2, sTex2 ? sTex2.t : null, ps.u.T1);
    const target = toScreen ? { f: null, w: cw, h: ch } : bd, sx = target.w / W, sy = target.h / H;
    gl.uniform2f(ps.u.R, target.w, target.h); gl.uniform1f(ps.u.D, sx); gl.uniform1f(ps.u.LT, env.lt); gl.uniform1f(ps.u.TM, ease(env.sm)); gl.uniform1f(ps.u.SAT, env.sat); gl.uniform1f(ps.u.BG, E.bg);
    gl.uniform3f(ps.u.AC, ...env.acc);
    const st = stageRect();
    if (st) {
      const r = st.r; gl.uniform4f(ps.u.SR, (r.left + r.width / 2) * sx, (H - r.top - r.height / 2) * sy, r.width / 2 * sx, r.height / 2 * sy); gl.uniform1f(ps.u.SRR, st.rad * sx);
      const q = env.spriteRect ? env.spriteRect(r) : null;
      if (q) gl.uniform4f(ps.u.TR, q.x * sx, (H - q.y - q.h) * sy, q.w * sx, q.h * sy); else gl.uniform4f(ps.u.TR, -1, -1, 0, 0);
    } else gl.uniform4f(ps.u.SR, 0, 0, 0, 0);
    draw(ps, target.f, target.w, target.h);
    if (toScreen) return;
    // blur pyramid for scattering
    down(bd, b1, .5); down(b1, b2, .5);
    const bb = kawase(b2, b2b, [1, 2]); E._b2 = bb;
    down(bb, b3, 1); E._b3 = kawase(b3, b3b, [1, 2, 3, 4]);
  }
  function packMat(s, i, light, envT) {
    const m = E.materials[s.mat] || E.materials.satin, p = s.press * (s.bump ? 0 : 1);
    // press: surface compresses (thinner, flatter top, slightly wider bezel), never wobbles past rest
    U.P0.set([m.ior, m.thickness * (1 - .22 * p), m.curvature * (1 + .35 * p), m.edge * (1 + .12 * p)], i * 4);
    U.P1.set([m.refraction, m.falloff, m.dispersion, m.transmission], i * 4);
    U.P2.set([m.roughness, m.blur, m.saturation, m.scatter], i * 4);
    U.P3.set([m.fresnel, m.specular * (1 + .25 * s.hov), m.specWidth, m.shadow], i * 4);
    const tc = m.tintEnv ? (light ? [.97, .96, .94].map((v, j) => v * .8 + envT[j] * .2) : envT.map((v) => Math.sqrt(v) * .5)) : hex3(m.tint);
    U.P4.set([...tc, m.tintAmt], i * 4);
  }
  function renderGlass() {
    const cw = canvas.width, ch = canvas.height, sx = cw / W;
    let n = 0;
    for (const s of shapes) {
      if (n >= NS) break; const r = s.rect; if (!r || !r.width || s.el.offsetParent === null && getComputedStyle(s.el).position !== 'fixed') continue;
      const cs = getComputedStyle(s.el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const p = s.bump ? 0 : s.press, sc = 1 - .012 * p;
      const rr = cs.borderTopLeftRadius, rad = rr.endsWith('%') ? 1e4 : parseFloat(rr) || 0;
      U.G0.set([s.x * sx, (H - s.y) * sx, s.w * sc * sx, s.h * sc * sx], n * 4);
      U.G1.set([rad * sx * sc, s.type, s.bump ? 1 : 0, s.k], n * 4);
      packMat(s, n, env.lt > .5, env.c1);
      U.IA.set([s.hx, H - s.hy, s.press, s.hov], n * 4);
      n++;
    }
    const legacy = E.variant === 'A';
    const pg = legacy ? progs.legacy : glassProg(TIER[E.tier].q); gl.useProgram(pg.p); const u = pg.u;
    bind(0, bd.t, u.BD);
    if (!legacy) { bind(1, b1.t, u.B1); bind(2, E._b2.t, u.B2); bind(3, E._ev.t, u.EV); bind(4, E._b3.t, u.B3); }
    gl.uniform2f(u.R, cw, ch); gl.uniform1f(u.D, sx); gl.uniform1f(u.T, (performance.now() % 1000) / 1000); gl.uniform1f(u.LT, env.lt); gl.uniform1i(u.N, n);
    gl.uniform4fv(u.G0, U.G0); gl.uniform4fv(u.G1, U.G1); gl.uniform4fv(u.P2, U.P2);
    if (legacy) { const L = lightDir(); gl.uniform2f(u.LP, (W / 2 + L[0] * W) * sx, (H / 2 + L[1] * H) * sx); }
    else {
      gl.uniform4fv(u.P0, U.P0); gl.uniform4fv(u.P1, U.P1); gl.uniform4fv(u.P3, U.P3); gl.uniform4fv(u.P4, U.P4); gl.uniform4fv(u.IA, U.IA);
      gl.uniform3f(u.L, ...lightDir()); gl.uniform3f(u.ENV1, ...env.c1); gl.uniform3f(u.ENV2, ...env.c2);
      gl.uniform1fv(u.LY, new Float32Array(LAYERS.map((k) => (E.layers[k] ? 1 : 0))));
      gl.uniform1f(u.DBG, DEBUG.indexOf(E.debug));
    }
    draw(pg, null, cw, ch);
  }
  E.start = () => { resize(); requestAnimationFrame(frame); };
  E.stop = () => { running = false; };
  E.setQuality(opt.quality || 'auto'); if (opt.tier) setTier(opt.tier);
  return E;
}
G.TLLGlass = { create, PARAMS, GLOBALS, PRESETS, LAYERS, DEBUG, TIERS, GLOBAL_DEF };
})(window);
