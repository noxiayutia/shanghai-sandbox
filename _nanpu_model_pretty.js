const _internal = (function (e, t, n, r, i, a, o, s, c, l, u, d, f, p, m, h, g, _, v, y, b) {
  
var x={
    nearTowerZ:0,farTowerZ:420,deckStartZ:-100,deckEndZ:520,deckW:30,deckT:2.6,deckTopY:46,lanes:6,towerH:150,colW:5,colD:8,colGap:36,crossBeamY:118,crossBeamH:9,crossBeamT:5,lowerBeamY:40,lowerBeamH:5,capH:2.4,cablesPerFan:20,cableR:.13,cableTopY:141,cableAnchorDrop:58,cableNearZ:26,cableFarZ:196,cableNearZSide:20,cableFarZSide:92,cableDeckX:13.2,cableTowerX:18,railH:1.25,railCapH:.18,railPostStep:15,pierW:3.6,pierD:4.5,pierX:10,pierStep:50
  },S={
    deckBottom:x.deckTopY-x.deckT,deckCenter:x.deckTopY-x.deckT/2,deckLen:x.deckEndZ-x.deckStartZ,deckMid:(x.deckStartZ+x.deckEndZ)/2,towerTop:x.towerH,nameY:x.crossBeamY
  },C={
    tower:new i({
      color:0xe8e6df
    }),towerShade:new i({
      color:0xd6d3ca
    }),base:new i({
      color:0xc4c1b8
    }),deckSide:new i({
      color:9278102
    }),deckBottom:new i({
      color:7633020
    }),cable:new i({
      color:0xb7bab6
    }),rail:new i({
      color:0xc9c6bd
    }),railCap:new i({
      color:0xe2dfd6
    }),pier:new i({
      color:0xc2bfb6
    }),red:new i({
      color:0xb5352f
    })
  };
  function w(e,t,n,r,i,a,s,c){
    let l=new o(new d(t,n,r),c);
    return l.position.set(i,a,s),e.add(l),l
  }function ee(e,n,r,i,a){
    let c=new t().subVectors(r,n),l=c.length(),u=new o(new s(i,i,l,6,1),a);
    return u.position.copy(n).add(r).multiplyScalar(.5),u.quaternion.setFromUnitVectors(new t(0,1,0),c.clone().normalize()),e.add(u),u
  }function te(){
    let t=__createSafeCanvas();
    t.width=512,t.height=512;
    let n=t.getContext(`2d`);
    n.fillStyle=`#6c7175`,n.fillRect(0,0,512,512);
    let i=512/x.lanes;
    for(let e=1;
    e<x.lanes;
    e+=1){
      if(e===x.lanes/2)continue;
      let t=e*i;
      for(let e=0;
      e<512;
      e+=64)n.fillStyle=`#e2dfd6`,n.fillRect(t-1.5,e,3,34)
    }n.fillStyle=`#d5b358`,n.fillRect(252,0,3,512),n.fillRect(257,0,3,512),n.fillStyle=`#e2dfd6`,n.fillRect(5,0,4,512),n.fillRect(503,0,4,512);
    let a=new h(t);
    return a.wrapS=e,a.wrapT=e,a.repeat.set(1,12),a.colorSpace=r,a.anisotropy=8,a
  }function ne(){
    let e=__createSafeCanvas();
    e.width=1024,e.height=256;
    let t=e.getContext(`2d`);
    t.clearRect(0,0,e.width,e.height),t.fillStyle=`#b5352f`,t.font=`bold 152px "Microsoft YaHei", "SimHei", "PingFang SC", sans-serif`,t.textAlign=`center`,t.textBaseline=`middle`,t.fillText(`南浦大桥`,e.width/2,e.height/2+6);
    let n=new h(e);
    return n.colorSpace=r,n.anisotropy=8,n
  }var T=null;
  function E(e,t){
    let n=x.colGap/2;
    for(let r of[-1,1]){
      let i=r*n;
      w(e,x.colW+3,2,x.colD+3,i,1,t,C.base),w(e,x.colW,x.towerH-2,x.colD,i,(x.towerH+2)/2,t,C.tower);
      let a=S.deckBottom-12;
      w(e,x.colW+1.8,a,x.colD+1.2,i,2+a/2,t,C.towerShade),w(e,x.colW+.6,x.capH,x.colD+.6,i,x.towerH+x.capH/2,t,C.towerShade)
    }let r=x.colGap+x.colW;
    w(e,r,x.crossBeamH,x.crossBeamT,0,x.crossBeamY,t,C.tower),w(e,r,x.lowerBeamH,x.crossBeamT,0,x.lowerBeamY,t,C.towerShade)
  }function re(e){
    let t=new i({
      map:te()
    }),n=[C.deckSide,C.deckSide,t,C.deckBottom,C.deckSide,C.deckSide],r=new o(new d(x.deckW,x.deckT,S.deckLen),n);
    r.position.set(0,S.deckCenter,S.deckMid),e.add(r);
    for(let t of[-1,1]){
      let n=t*(x.deckW/2+.25);
      w(e,.35,x.railH,S.deckLen,n,x.deckTopY+x.railH/2,S.deckMid,C.rail),w(e,.55,x.railCapH,S.deckLen,n,x.deckTopY+x.railH+x.railCapH/2,S.deckMid,C.railCap);
      for(let t=x.deckStartZ+8;
      t<x.deckEndZ;
      t+=x.railPostStep)w(e,.55,x.railH+.25,.6,n,x.deckTopY+(x.railH+.25)/2,t,C.rail)
    }
  }function ie(e){
    let t=[[x.deckStartZ,x.nearTowerZ],[x.farTowerZ,x.deckEndZ]];
    for(let[n,r]of t)for(let t=n+x.pierStep/2;
    t<r;
    t+=x.pierStep)for(let n of[-1,1])w(e,x.pierW,S.deckBottom,x.pierD,n*x.pierX,S.deckBottom/2,t,C.pier)
  }function ae(e){
    let n=[x.nearTowerZ,x.farTowerZ],r=x.cablesPerFan;
    for(let i of n)for(let n of[-1,1])for(let a of[-1,1])for(let o=0;
    o<r;
    o+=1){
      let s=o/(r-1),c=x.cableTopY-s*x.cableAnchorDrop,l=i===x.nearTowerZ&&n>0||i===x.farTowerZ&&n<0,u=l?x.cableNearZ:x.cableNearZSide,d=i+n*(u+s*((l?x.cableFarZ:x.cableFarZSide)-u));
      ee(e,new t(a*x.cableTowerX,c,i),new t(a*x.cableDeckX,x.deckTopY+.35,d),x.cableR,C.cable)
    }
  }function D(e,t){
    T||=ne();
    let n=new a(24,6),r=new y({
      map:T,alphaTest:.5,side:0,toneMapped:!1
    }),i=new o(n,r);
    i.position.set(0,S.nameY,t+x.crossBeamT/2+.07),e.add(i);
    let s=new o(n,r);
    s.position.set(0,S.nameY,t-x.crossBeamT/2-.07),s.rotation.y=Math.PI,e.add(s)
  }function O(){
    let e=new u;
    return e.name=`NanpuBridge`,re(e),E(e,x.nearTowerZ),E(e,x.farTowerZ),ie(e),ae(e),D(e,x.nearTowerZ),D(e,x.farTowerZ),e.userData={
      units:`meter`,up:`+Y`,forward:`+Z`,origin:`near tower base center at XZ (0, 0)`,minY:0,dim:{
        ...x
      },levels:{
        ...S
      },observed:[`H 型门式桥塔（横向双柱 + 上横梁 + 下横梁，塔下部收分）`,`双塔跨越江面，主跨由斜拉索承托`,`扇形布置斜拉索，左右双索面、沿桥轴前后对称`,`桥面多车道、中央分隔、两侧连续护栏`,`两岸曲线／螺旋形引桥匝道（实拍可见，本轮按拼接要求省略）`,`塔上横梁红色中文桥名「南浦大桥」`,`白色塔身、边跨设桥墩`],omitted:[`两端螺旋引桥匝道：坡道板体、匝道护栏、匝道支撑柱全部不建模`,`匝道与主桥端头之间的接驳过渡段`],stitch:{
        note:`桥面两端为平切口，无几何伸出端头之外，可直接与相邻路段／桥段对接`,axis:`+Z 为前进方向；近塔基座中心 (0, 0) 为 XZ 原点`,ends:[{
          side:`near`,z:x.deckStartZ,topY:x.deckTopY,width:x.deckW,thickness:x.deckT
        },{
          side:`far`,z:x.deckEndZ,topY:x.deckTopY,width:x.deckW,thickness:x.deckT
        }]
      },estimated:[`桥塔精确厚度与截面尺寸（无正侧面实拍，仅按外形近似）`,`斜拉索数量与索径、塔上／桥面锚点间距（实拍分辨率不足）`,`桥下基础与水下部分（完全未建模）`,`主跨 420 m、塔高 150 m、桥宽 30 m、桥面标高 46 m、6 车道`,`两塔间距、边跨长度、桥墩尺寸与间距、两端平切口位置`,`横梁标高、桥名贴片尺寸与色彩（夜景灯光下真实色不可辨）`,`梁底／箱梁断面、索梁锚具、支座与伸缩缝（实拍不可见，未建模）`]
    },e
  }
  return {
     spec: x, create: O 
  };
  
