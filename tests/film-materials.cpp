// Standalone checks on the CPU film's actual material functions.
#define main trace_main
#include "../scripts/film/trace.cpp"
#undef main
#include <cassert>
int main(){
    V z{0,0,1};
    float rough=.45f;
    // One saw cut every three metres, with clear concrete mid-panel.
    float mid=finish(3,{1.5f,.8f,0},z,rough);
    float joint=finish(3,{3.f,.8f,0},z,rough);
    assert(mid>joint*1.25f);
    // The two bevels should shade in opposite directions without changing
    // the surface's geometric orientation or becoming non-unit vectors.
    V left=relief(3,{2.998f,.8f,0},z);
    V right=relief(3,{3.002f,.8f,0},z);
    assert(left.x>.1f && right.x<-.1f);
    assert(left.z>.85f && right.z>.85f);
    assert(abs(left.length()-1)<1e-5f);
    assert(abs(right.length()-1)<1e-5f);
    assert(relief(10,{0,0,0},z).z==1);
    V d=V{.6f,0,-.8f};
    V into=glassRay(d,z,true,.5f);
    assert(abs(into.x-.4f)<1e-5f);
    assert((glassRay(into,z,false,.5f)-d).length()<1e-5f);
    assert(glassRay({.8f,0,-.6f},z,false,.99f).z>0);
    assert(glassRay(d,z,true,0).z>0);
}
