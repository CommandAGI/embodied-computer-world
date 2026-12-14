// Offline CPU renderer for the triangle stream from capture.mjs. Linear RGB,
// metres, Z up. Each sample integrates a thin-lens ray, rectangular emitters,
// diffuse interreflection and rough specular reflection. No platform SDK.
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <thread>
#include <vector>
using namespace std;

constexpr float pi=3.14159265359f;
struct V {
    float x,y,z;
    float operator[](int i)const{return i==0?x:i==1?y:z;}
    V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
    V operator*(V b)const{return {x*b.x,y*b.y,z*b.z};}
    V operator*(float b)const{return {x*b,y*b,z*b};}
    float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
    V cross(V b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
    float length()const{return sqrtf(dot(*this));}
    V unit()const{return *this*(1/max(1e-12f,length()));}
};
constexpr V one={1,1,1};
V low(V a,V b){return {min(a.x,b.x),min(a.y,b.y),min(a.z,b.z)};}
V high(V a,V b){return {max(a.x,b.x),max(a.y,b.y),max(a.z,b.z)};}
float sat(float x){return clamp(x,0.f,1.f);}
struct Random {
    uint32_t state;
    float operator()() {
        state=state*747796405u+2891336453u;
        uint32_t x=((state>>((state>>28)+4))^state)*277803737u;
        return float(((x>>22)^x)>>8)*0x1p-24f;
    }
};
struct Ray {
    V p,d,inv;
    Ray(V p,V d):p(p),d(d),inv{1/d.x,1/d.y,1/d.z}{}
};
struct Tri {
    V p[3],n[3],c[3],emission;
    float rough,metal,kind,opacity;
    V center()const{return (p[0]+p[1]+p[2])*(1.f/3);}
};
static_assert(sizeof(Tri)==34*sizeof(float));
struct Node {
    V lo=one*1e20f,hi=one*-1e20f;
    int first=0,count=0,left=0,right=0;
    float entry(const Ray& r,float far)const{
        V s=(lo-r.p)*r.inv,t=(hi-r.p)*r.inv;
        V a=low(s,t),b=high(s,t);
        float near=max(0.f,max(a.x,max(a.y,a.z)));
        return near<=min(far,min(b.x,min(b.y,b.z)))?near:1e30f;
    }
};
vector<Tri> triangles;
uint32_t screenWidth=0,screenHeight=0;
vector<V> framebuffer;
V screenColor(V uv){
    if(framebuffer.empty())return {};
    float x=sat(uv.x)*(screenWidth-1),y=sat(uv.y)*(screenHeight-1);
    unsigned u=x,v=y;
    auto read=[](unsigned i,unsigned j){return framebuffer[min(j,screenHeight-1)*screenWidth+min(i,screenWidth-1)];};
    x-=u;y-=v;
    return (read(u,v)*(1-x)+read(u+1,v)*x)*(1-y)+(read(u,v+1)*(1-x)+read(u+1,v+1)*x)*y;
}
vector<Node> nodes;
int build(int offset,int end,int depth=0) {
    Node n;
    n.first=offset; n.count=end-offset;
    V lo=n.lo, hi=n.hi;
    for(int i=offset;i<end;i++){
        auto &t=triangles[i];
        for(V p:t.p){n.lo=low(n.lo,p);n.hi=high(n.hi,p);}
        lo=low(lo,t.center());hi=high(hi,t.center());
    }
    int id=nodes.size();
    nodes.emplace_back();
    if(n.count>5) {
        V size=hi-lo;
        int axis=size.x>size.y?0:1;
        if(size.z>size[axis])axis=2;
        int mid=offset;
        if(n.count>=18 && depth<44){
            // Surface-area heuristic. Partitioning by number of triangles
            // alone makes long walls overlap every chair and person.
            constexpr int bins=12;
            struct Bounds {
                V lo=one*1e20f,hi=one*-1e20f;
                int count=0;
                void push(V a,V b,int n){lo=low(lo,a);hi=high(hi,b);count+=n;}
                float cost()const{
                    if(!count)return 0;
                    V s=hi-lo;return count*(s.x*s.y+s.y*s.z+s.x*s.z);
                }
            };
            auto bin=[&](const Tri &t,int a){
                return clamp(int((t.center()[a]-lo[a])*(bins/size[a])),0,bins-1);
            };
            float best=1e30f;
            int split=-1;
            for(int a=0;a<3;a++){
                if(size[a]<1e-7f)continue;
                Bounds b[bins],prefix,suffix;
                float costs[bins]={};
                for(int i=offset;i<end;i++){
                    auto &t=triangles[i];
                    b[bin(t,a)].push(low(low(t.p[0],t.p[1]),t.p[2]),high(high(t.p[0],t.p[1]),t.p[2]),1);
                }
                for(int i=0;i<bins-1;i++){
                    prefix.push(b[i].lo,b[i].hi,b[i].count);
                    costs[i]=prefix.cost();
                }
                for(int i=bins-1;i>0;i--){
                    suffix.push(b[i].lo,b[i].hi,b[i].count);
                    float cost=costs[i-1]+suffix.cost();
                    if(cost<best){best=cost;axis=a;split=i;}
                }
            }
            if(split>0)mid=partition(triangles.begin()+offset,triangles.begin()+end,
                [&](const Tri& t){return bin(t,axis)<split;})-triangles.begin();
        }
        if(mid==offset || mid==end){
            mid=(offset+end)/2;
            nth_element(triangles.begin()+offset,triangles.begin()+mid,triangles.begin()+end,
                [axis](const Tri &a,const Tri &b){return a.center()[axis]<b.center()[axis];});
        }
        n.left=build(offset,mid,depth+1);n.right=build(mid,end,depth+1);n.count=0;
    }
    nodes[id]=n;
    return id;
}
struct Hit {float dist=1000,u=0,v=0;int id=-1;};
bool intersect(const Ray &r,Hit &hit,bool shadow=false) {
    int stack[80]={0},top=1;
    while(top){
        const Node &n=nodes[stack[--top]];
        if(n.entry(r,hit.dist)>hit.dist)continue;
        if(!n.count) {
            float a=nodes[n.left].entry(r,hit.dist),b=nodes[n.right].entry(r,hit.dist);
            if(max(a,b)<hit.dist)stack[top++]=a<b?n.right:n.left;
            if(min(a,b)<hit.dist)stack[top++]=a<b?n.left:n.right;
            continue;
        }
        for(int i=n.first;i<n.first+n.count;i++){
            const Tri &t=triangles[i];
            if(shadow && (t.opacity<.5f || t.kind==9 || t.kind==11))continue;
            V e=t.p[1]-t.p[0],f=t.p[2]-t.p[0],p=r.d.cross(f);
            float det=e.dot(p);
            if(abs(det)<1e-12f)continue;
            float inv=1/det;
            V s=r.p-t.p[0];
            float u=s.dot(p)*inv;
            if(u<0 || u>1)continue;
            V q=s.cross(e);
            float v=r.d.dot(q)*inv;
            if(v<0||v+u>1)continue;
            float d=f.dot(q)*inv;
            if(d>.00004f && d<hit.dist){
                if(shadow)return true;
                hit={d,u,v,i};
            }
        }
    }
    return hit.id!=-1;
}

float noise(float x,float y) {
    float a=floorf(x),b=floorf(y);
    x-=a;y-=b;x*=x*(3-2*x);y*=y*(3-2*y);
    auto hash=[](int x,int y){Random r{uint32_t(x)*1597334677u+uint32_t(y)*3812015801u};return r()-.5f;};
    return ((1-x)*hash(a,b)+x*hash(a+1,b))*(1-y)+((1-x)*hash(a,b+1)+x*hash(a+1,b+1))*y;
}
// Grain in metres, with different frequency bands for pores, saw marks and figure.
float finish(int kind,V p,V n,float &rough) {
    float x=abs(n.x)>.7?p.y:p.x, y=abs(n.z)>.7?p.y:p.z;
    if(kind==1||kind==2){
        float edge=1;
        if(kind==1){
            float row=floorf(y/.155f), board=floorf((x+row*.613f)/1.65f);
            float u=x+row*.613f-board*1.65f,v=y-row*.155f;
            edge*=.72f+.28f*sat(min(min(u,1.65f-u),min(v,.155f-v))*800);
            edge*=1+.18f*noise(row,board);
            y+=board*.481f;
        }
        float w=y+.008f*noise(4*x,12*y)+.001f*noise(8*x,65*y);
        float figure=noise(1.7f*x,w*21),grain=noise(5*x,w*180),fine=noise(35*x,w*1100);
        rough=clamp(rough+.095f*grain+.07f*fine,.18f,.94f);
        return edge*(1+.21f*figure+.14f*grain+.09f*fine+.04f*sinf(w*750+figure*7));
    }
    if(kind==3){
        float edge=min(abs(remainderf(x,3.f)),abs(remainderf(y,3.f)));
        float wear=noise(x*4,y*7)+.3f*noise(x*7,y*63);
        rough=clamp(rough+.18f*wear,.18f,.94f);
        // Trowel passes, coarse aggregate and pores. Traffic marks belong
        // to the scene's actual lane/scuff geometry, not an arbitrary sine.
        float pores=noise(x*480,y*480);
        float trowel=noise(1.7f*x,1.3f*y)+.35f*noise(9*x,2*y);
        rough=clamp(rough+.09f*trowel+.06f*pores+.18f*(1-sat(edge*220)),.18f,.97f);
        return (.53f+.47f*sat(edge*215))*(1+.13f*wear+.13f*noise(x*24,y*24)+
            .15f*pores+.10f*trowel);
    }
    if(kind==4) return 1+.065f*sinf(5400*x)*sinf(5100*y)+.075f*noise(x*850,y*850);
    if(kind==5) {rough=clamp(rough+.15f*noise(x*20,y*1300),.09f,.95f);return 1+.06f*noise(x*40,y*820);}
    if(kind==6) return 1+.035f*noise(x*310,y*310)+.065f*noise(x*41,y*41);
    if(kind==7) return 1+.31f*noise(x*1100,y*45);
    if(kind==8) return 1+.02f*noise(x*5,y*5)+.04f*noise(x*260,y*260);
    return 1;
}
// Shading normals only. Keep the original geometric normal for visibility
// and secondary ray offsets. Attenuate high frequencies under a large pixel.
V relief(int kind,V p,V n,float footprint=0) {
    float micro=1/(1+footprint*730);
    if(kind==3 && abs(n.z)>.9f){
        auto slope=[](float x){
            float d=remainderf(x,3.f);
            return -.36f*clamp(d*850,-1.f,1.f)*sat((.0047f-abs(d))*460);
        };
        float joint=1/(1+footprint*130);
        V bevel{slope(p.x),slope(p.y),0};
        V grit{noise(410*p.x,395*p.y),noise(390*p.y,427*p.x),0};
        return (n+bevel*joint+grit*(.13f*micro)).unit();
    }
    if(kind!=1 && kind!=2 && kind!=4 && kind!=5 && kind!=8)return n;
    V u=abs(n.x)<.76f?V{1,0,0}:V{0,1,0};
    V v=n.cross(u).unit();
    u=v.cross(n);
    float x=p.dot(u),y=p.dot(v);
    V offset{};
    if(kind==4)offset=(u*sinf(x*5400)+v*sinf(y*5100))*.07f;
    if(kind==5)offset=v*(.12f*noise(x*13,y*1600))+u*(.014f*noise(x*82,y*53));
    if(kind==8)offset=(u*noise(x*230,y*270)+v*noise(y*250,x*200))*.035f;
    if(kind==1||kind==2)offset=v*(.07f*noise(x*34,y*540));
    return (n+offset*micro).unit();
}

// Closed glazing with air on either side. Track entry/exit from winding and
// preserve total internal reflection at grazing exit angles.
V glassRay(V d,V normal,bool entering,float sample){
    const float ior=1.50f;
    float eta=entering?1/ior:ior;
    float cosine=sat(-d.dot(normal));
    float q=1-eta*eta*(1-cosine*cosine);
    float f=.04f+.96f*powf(1-(entering?cosine:sqrtf(max(0.f,q))),5);
    if(q<=0||sample<f)return d+normal*(2*cosine);
    return (d*eta+normal*(eta*cosine-sqrtf(q))).unit();
}
// Project the ray through the opening onto successive streets. The view
// shifts with the lens position. Farther blocks fade into aerial haze.
V streetscape(V p,V dir,V n,bool evening){
    bool east=abs(n.x)>abs(n.y);
    float c=max(.001f,abs(east?dir.x:dir.y));
    float x=east?p.y:p.x,dx=(east?dir.y:dir.x)/c,dz=dir.z/c;
    V haze=evening?V{.19,.26,.4}:V{2.85,3.23,3.65};
    for(int layer=0;layer<3;layer++){
        float d=22+layer*29, w=13+layer*6;
        float u=(x+d*dx+layer*11)/w,block=floorf(u),local=(u-block)*w;
        if(local<.42f)continue;
        float z=p.z+dz*d+10;
        float top=3.1f*floorf(4.6f+layer*1.65f+noise(block,17+layer)*6);
        if(z>top+.35f && (local<4||local>7||z>top+1.5f))continue;
        float row=floorf(z/3.1f),col=floorf(local/1.44f);
        float v=z-row*3.1f,t=local-1.44f*col;
        float brick=noise(block,3+layer);
        V color=V{1.14f+brick*.8f,1.09f+brick*.44f,.99f+brick*.22f}*(.74f+noise(block,layer)*.54f);
        if(evening)color=color*.13f;
        if(z<top && v>.74f&&v<2.88f&&t>.16f&&t<1.35f&&local<w-.7f){
            float a=noise(col+block*33,row+layer*80);
            color=evening?(a>.28f?V{2.1f,1.28f,.64f}:V{.035,.052,.105}):
                V{.36f,.54f,.69f}*(1+.54f*a+sat(z/top)*.34f);
            if(t>.72f&&t<.78f)color=color*.45f;
        }else if(v>.57f&&v<.74f)color=color*.53f;
        if(z>top && z<top+.1f)color=color*.48f;
        float air=.12f+.16f*layer;
        return color*(1-air)+haze*air;
    }
    float slope=sat(.12f+dir.z*1.65f+noise(dx*3,dz*11)*.16f);
    return haze*(1-slope)+(evening?V{.03,.05,.13}:V{1.04,1.87,3.3})*slope;
}
struct Light {V center,a,b,color;};
vector<Light> lights;
V local(V n,float phi,float cosTheta){
    V a=(abs(n.x)>.5f?V{0,1,0}:V{1,0,0}).cross(n).unit(),b=n.cross(a);
    return n*cosTheta+(a*cosf(phi)+b*sinf(phi))*sqrtf(sat(1-cosTheta*cosTheta));
}
V fresnel(V f,float c) {return f+(one-f)*powf(1-sat(c),5);}
float browOpacity(V uv) {
    float u=sat(uv.x),v=uv.y;
    float center=.56f+.16f*sinf(pi*powf(u,.85f))-.14f*powf(u,1.8f);
    float edge=sat((u-.03f)/.15f)*sat((.97f-u)/.29f);
    float width=.30f*(1-.5f*powf(u,1.45f))*edge;
    if(width<1e-4f)return 0;
    float offset=(v-center)/width;
    float fibers=.88f+.08f*sinf(2*pi*(38*u-1.6f*offset))+.04f*sinf(2*pi*(67*u+.9f*offset));
    return edge*expf(-.875f*offset*offset)*fibers;
}
V radiance(Ray r,Random &rng,int depth,float pixelAngle){
    V result{},through=one;
    bool specular=true;int passes=0;
    for(int k=0;k<depth;k++){
        Hit h;
        if(!intersect(r,h)){
            result=result+through*V{.54f,.66f,.83f}*(.4f+.6f*sat(r.d.z));
            break;
        }
        const Tri &t=triangles[h.id];
        V p=r.p+r.d*h.dist;
        float alpha=t.opacity;
        if(t.kind==13){
            V face=(t.p[1]-t.p[0]).cross(t.p[2]-t.p[0]).unit();
            bool entering=face.dot(r.d)<0;
            V dir=glassRay(r.d,entering?face:face*-1,entering,rng());
            if(!entering)through=through*V{.973f,.992f,.989f};
            r=Ray(p+dir*.0001f,dir);
            if(++passes<=12)k--;
            continue;
        }
        if(t.kind==11)alpha*=browOpacity(t.c[0]*(1-h.u-h.v)+t.c[1]*h.u+t.c[2]*h.v);
        if(alpha<1 && rng()>=alpha) {
            // Do not spend two diffuse bounces traversing thin glazing.
            r=Ray(p+r.d*.0001f,r.d);
            if(++passes<=12)k--;
            continue;
        }
        auto mix=[&](const V *a){return a[0]*(1-h.u-h.v)+a[1]*h.u+a[2]*h.v;};
        V n=mix(t.n).unit(),gn=(t.p[1]-t.p[0]).cross(t.p[2]-t.p[0]).unit();
        if(gn.dot(r.d)>0)gn=gn*-1;
        if(n.dot(gn)<0)n=n*-1;
        if(n.dot(r.d)>=0 || n.dot(gn)<.2f)n=gn;
        V shading=relief(t.kind,p,n,pixelAngle*h.dist);
        if(shading.dot(gn)>.2f && shading.dot(r.d)<0)n=shading;
        p=p+gn*.00012f;
        float rough=clamp(t.rough,.06f,1.f);
        V base=low(one,mix(t.c)*finish(t.kind,p,n,rough));
        if(t.kind==10){
            result=result+through*screenColor(mix(t.c))*1.55f;
            base=one*.012f;
        }
        if(t.kind==9){
            if(specular) {
                float f=.045f+.955f*powf(1-sat(-gn.dot(r.d)),5);
                result=result+through*streetscape(p,r.d,gn,t.emission.z<.2f)*(1-f);
                through=through*f;
                r=Ray(p,r.d-gn*(2*gn.dot(r.d)));
                continue;
            }
            break;
        }
        if(t.kind==11)base=t.emission;
        else result=result+through*t.emission;
        V f0=one*.04f*(1-t.metal)+base*t.metal;
        V diffuse=base*(1-t.metal);
        if(t.kind==6)f0=one*.028f;
        if(t.kind==7)f0=one*.034f;
        float nv=max(.001f,-n.dot(r.d)),a=rough*rough,a2=a*a;
        for(const auto& l:lights){
            V to=l.center+l.a*(rng()-.5f)+l.b*(rng()-.5f)-p;
            float d=to.length();
            V dir=to*(1/d);
            float nl=n.dot(dir);
            if(nl<=0 || gn.dot(dir)<=0)continue;
            float area=abs(l.a.cross(l.b).dot(dir));
            Hit occ;occ.dist=d-.0004f;
            if(intersect(Ray(p,dir),occ,true))continue;
            V half=(dir-r.d).unit();
            float nh=sat(n.dot(half)),den=nh*nh*(a2-1)+1;
            float D=a2/(pi*den*den);
            float vis=.5f/(nl*sqrtf(nv*nv*(1-a2)+a2)+nv*sqrtf(nl*nl*(1-a2)+a2));
            V F=fresnel(f0,dir.dot(half));
            V brdf=(one-F)*diffuse*(1/pi)+F*(D*vis);
            // Approximate short-range dermal scattering with a broader red
            // response near the terminator. Normalize the cosine integral.
            if(t.kind==6) {
                V scatter=V{.16f,.071f,.04f}*((1-1.5f*nl)/(.2f+nl));
                brdf=brdf+diffuse*scatter*(1/pi);
            }
            // Soft velvet-like retroreflection from grazing textile fibers.
            if(t.kind==4) {
                float sheen=powf(1-sat(dir.dot(half)),5.f);
                brdf=brdf+(one*.035f+diffuse*.18f)*(sheen/pi);
            }
            result=result+through*l.color*brdf*(area*nl/(d*d));
        }
        float chance=.12f+.75f*t.metal;
        specular=rng()<chance;
        if(specular) {
            float u=rng();
            V half=local(n,2*pi*rng(),sqrtf((1-u)/(1+(a2-1)*u)));
            float vh=-r.d.dot(half);
            if(vh<=0)break;
            V dir=r.d+half*(2*vh);
            float nl=n.dot(dir);
            if(nl<=0||gn.dot(dir)<=0)break;
            auto G=[a2](float x){return 2*x/(x+sqrtf(x*x*(1-a2)+a2));};
            through=through*fresnel(f0,vh)*(G(nl)*G(nv)*vh/(chance*nv*max(.001f,n.dot(half))));
            r=Ray(p,dir);
        }else{
            V dir=local(n,2*pi*rng(),sqrtf(rng()));
            if(dir.dot(gn)<=0)break;
            through=through*diffuse*(one-fresnel(f0,nv))*(1/(1-chance));
            r=Ray(p,dir);
        }
        if(k>=2){
            float survival=clamp(max({through.x,through.y,through.z}),.1f,.95f);
            if(rng()>survival)break;
            through=through*(1/survival);
        }
    }
    return low(result,one*12);
}

int main(int argc,char** argv) {
    if(argc!=8){cerr<<"trace scene.bin output.ppm width height samples depth threads\n";return 1;}
    const int width=stoi(argv[3]),height=stoi(argv[4]),samples=stoi(argv[5]),depth=stoi(argv[6]),threads=stoi(argv[7]);
    if(width<1||height<1||width>16384||height>16384||samples<1||depth<1||threads<1||threads>128)return 2;
    ifstream input(argv[1],ios::binary);
    V eye,target,settings;
    uint32_t count=0;
    auto read=[&](auto &a){input.read(reinterpret_cast<char*>(&a),sizeof(a));};
    read(eye);read(target);read(settings);read(count);
    if(!input || count>256)return 3;
    lights.resize(count);
    for(auto &l:lights)read(l);
    read(count);
    if(!input||!count||count>10000000)return 4;
    triangles.resize(count);
    input.read(reinterpret_cast<char*>(triangles.data()),sizeof(Tri)*count);
    if(!input)return 5;
    if(input.peek()!=EOF){
        read(screenWidth);read(screenHeight);
        if(!input||!screenWidth||!screenHeight||screenWidth>8192||screenHeight>8192)return 7;
        vector<uint8_t> data(3*screenWidth*screenHeight);
        input.read(reinterpret_cast<char*>(data.data()),data.size());
        if(!input)return 8;
        auto linear=[](float b){b/=255;return b<.04045f?b/12.92f:powf((b+.055f)/1.055f,2.4f);};
        framebuffer.resize(screenWidth*screenHeight);
        for(unsigned i=0;i<framebuffer.size();i++)
            framebuffer[i]={linear(data[3*i]),linear(data[3*i+1]),linear(data[3*i+2])};
    }
    build(0,count);
    V view=(target-eye).unit(),right=view.cross({0,0,1}).unit(),up=right.cross(view);
    float scale=2*tanf(settings.x*pi/360)/height, focus=(target-eye).length();
    vector<uint8_t> image(width*height*3);
    struct Feature { V color{},normal{}; float depth=0,detail=1; };
    vector<Feature> features(width*height);
    vector<V> estimate(width*height),scratch(width*height);
    atomic<int> next{0};
    auto render=[&](){
        while(true){
            int y=next.fetch_add(1);
            if(y>=height)break;
            for(int x=0;x<width;x++){
                int i=y*width+x;
                Random rng{uint32_t(i)*831983u+13091u};
                V sum{};
                const float phase=rng();
                for(int s=0;s<samples;s++){
                    // One sample per horizontal stratum. Cranley-Patterson
                    // rotation keeps the vertical pattern off the same diagonal.
                    float dx=(x+(s+rng())/samples-.5f*width)*scale;
                    float dy=(.5f*height-y-fmodf(s*.61803399f+phase+rng()/samples,1.f))*scale;
                    float phi=2*pi*rng(),rho=settings.y*sqrtf(rng());
                    V offset=(right*cosf(phi)+up*sinf(phi))*rho;
                    Ray ray(eye+offset,((view+right*dx+up*dy)*focus-offset).unit());
                    sum=sum+radiance(ray,rng,depth,scale);
                }
                // Mild off-axis transmission falloff based on field angle.
                float u=(x+.5f-width*.5f)*scale,v=(y+.5f-height*.5f)*scale;
                float cos2=1/(1+u*u+v*v);
                estimate[i]=sum*((.78f+.22f*cos2*cos2)*settings.z/samples);
                Hit h;
                if(intersect(Ray(eye,(view+right*((x+.5f-.5f*width)*scale)+up*((.5f*height-y-.5f)*scale)).unit()),h)){
                    auto &t=triangles[h.id];
                    auto mix=[&](const V *v){return v[0]*(1-h.u-h.v)+v[1]*h.u+v[2]*h.v;};
                    V normal=mix(t.n).unit();
                    if(normal.dot(normal)<.01f)normal=(t.p[1]-t.p[0]).cross(t.p[2]-t.p[0]).unit();
                    V point=eye+(view+right*((x+.5f-.5f*width)*scale)+up*((.5f*height-y-.5f)*scale)).unit()*h.dist;
                    // Demodulate the high-frequency material signal. Filter
                    // radiance, then restore the grain the filter would remove.
                    float rough=t.rough;
                    float detail=1+(finish(t.kind,point,normal,rough)-1)*.75f;
                    features[i]={t.kind==10?screenColor(mix(t.c)):t.kind==11?t.emission:mix(t.c),normal,h.dist,detail};
                    estimate[i]=estimate[i]*(1/detail);
                }
            }
        }
    };
    vector<thread> workers;
    for(int i=0;i<threads;i++)workers.emplace_back(render);
    for(auto &w:workers)w.join();
    // Limit isolated Monte Carlo outliers using the second-brightest
    // neighboring sample on the same surface. Keep true silhouettes and
    // small highlights on separate materials untouched.
    scratch=estimate;
    for(int y=1;y<height-1;y++)for(int x=1;x<width-1;x++){
        const int i=y*width+x;
        const auto &a=features[i];
        float high=0,second=0;
        int count=0;
        for(int v=-1;v<=1;v++)for(int u=-1;u<=1;u++){
            if(!v&&!u)continue;
            int j=i+v*width+u;
            const auto &b=features[j];
            if(a.normal.dot(b.normal)<.9f || abs(a.depth-b.depth)>.04f ||
               (a.color-b.color).length()>.06f) continue;
            float l=estimate[j].length();
            if(l>=high){second=high;high=l;}else second=max(second,l);
            count++;
        }
        float limit=second*1.65f+.015f;
        if(count>=4 && estimate[i].length()>limit) scratch[i]=estimate[i]*(limit/estimate[i].length());
    }
    scratch.swap(estimate);
    // Edge-aware à trous filter. Never mix across material, normal or depth
    // discontinuities. High sample counts preserve progressively more detail.
    const float kernel[]={1,4,6,4,1};
    const int radius=samples>=512?1:samples>=96?2:4;
    for(int stride=1;stride<=radius;stride*=2){
        for(int i=0;i<width*height;i++){
            const auto &a=features[i];
            V sum{};
            float total=0;
            float bandwidth=(.14f+estimate[i].length())*2.30f/sqrtf(samples*stride);
            for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
                int j=i+y*stride*width+x*stride;
                if(j<0 || j>=width*height || abs(j%width-i%width)>2*stride)continue;
                const auto &b=features[j];
                float dz=abs(a.depth-b.depth)/(.002f+5*scale*a.depth*stride);
                float dn=1-sat(a.normal.dot(b.normal));
                if(a.normal.dot(a.normal)<.01f && b.normal.dot(b.normal)<.01f)dn=0;
                float dc=(a.color-b.color).length()/(.02f+.1f*a.color.length());
                float dl=(estimate[i]-estimate[j]).length()/bandwidth;
                float weight=kernel[x+2]*kernel[y+2]*expf(-dz*dz-36*dn-dc*dc-.25f*dl*dl);
                total+=weight;
                sum=sum+estimate[j]*weight;
            }
            scratch[i]=total>0?sum*(1/total):estimate[i];
        }
        scratch.swap(estimate);
    }
    for(int i=0;i<width*height;i++)for(int c=0;c<3;c++){
        float a=estimate[i][c]*features[i].detail;
        float linear=sat((a*(2.51f*a+.03f))/(a*(2.43f*a+.59f)+.14f));
        float srgb=linear<.0031308f?12.92f*linear:1.055f*powf(linear,1/2.4f)-.055f;
        image[3*i+c]=uint8_t(sat(srgb)*255+.5f);
    }
    ofstream out(argv[2],ios::binary);
    out<<"P6\n"<<width<<" "<<height<<"\n255\n";
    out.write(reinterpret_cast<char*>(image.data()),image.size());
    return out?0:6;
}
