import {corners,rearGap} from './geometry.mjs'

const rad=Math.PI/180, tau=Math.PI*2, clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)
const shift=([x,y],dx,dy)=>[x+dx,y+dy]
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const cycles=p=>p.map((a,i)=>[a,p[(i+1)%p.length]])
const label=n=>Math.round(n).toLocaleString('en-US')+' mm'
const pad=n=>String(n).padStart(2,'0')
function frame(x,y,deg=0){
  const c=Math.cos(deg*rad),s=Math.sin(deg*rad)
  return (u,v)=>[x+u*c-v*s,y+u*s+v*c]
}
function rect(f,x,y,w,d){return [f(x-w/2,y-d/2),f(x+w/2,y-d/2),f(x+w/2,y+d/2),f(x-w/2,y+d/2)]}
function ptIn(p,points){
 let inside=false
 for(let i=0,j=points.length-1;i<points.length;j=i++){
   const a=points[i],b=points[j]
   if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside
 }
 return inside
}
function outside(poly,t){
 const n=cycles(poly).map(([a,b])=>[(b[1]-a[1])/len(a,b),(a[0]-b[0])/len(a,b)])
 return poly.map(([x,y],i)=>{
   const a=n[(i-1+n.length)%n.length],b=n[i],k=t/(1+a[0]*b[0]+a[1]*b[1])
   return [x+(a[0]+b[0])*k,y+(a[1]+b[1])*k]
 })
}
function hull(points){
 const sorted=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 function half(seq){const out=[]
 for(let p of seq){while(out.length>=2){let a=out.at(-2),b=out.at(-1);if((b[0]-a[0])*(p[1]-b[1])>(b[1]-a[1])*(p[0]-b[0]))break;out.pop()}out.push(p)}
 out.pop();return out}
 return [...half(sorted),...half(sorted.reverse())]
}

export const freshView=()=>({mode:'three',yaw:-52,pitch:39,zoom:1,px:0,py:0})
export class Renderer{
 constructor(canvas,gizmo=null){
   this.canvas=canvas;this.gizmo=gizmo;this.c=canvas.getContext('2d');this.targets=[]
 }
 size(w,h,dpr){
   if(this.canvas.width!==Math.round(w*dpr)||this.canvas.height!==Math.round(h*dpr)){
     this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr)
   }
   this.w=w;this.h=h;this.dpr=dpr
   this.c.setTransform(dpr,0,0,dpr,0,0)
   this.c.lineCap='round';this.c.lineJoin='round'
 }
 camera(yaw,pitch){
   this.cs=Math.cos(yaw*rad);this.sn=Math.sin(yaw*rad);this.e=Math.sin(pitch*rad);this.v=Math.cos(pitch*rad)
 }
 raw([x,y],z=0){return [this.cs*x-this.sn*y,(this.sn*x+this.cs*y)*this.e-z*this.v]}
 depth([x,y]){return this.sn*x+this.cs*y}
 p(pos,z=0){const [x,y]=this.raw(pos,z);return [this.ox+x*this.k,this.oy+y*this.k]}
 flat(poly,z=0){return poly.map(p=>this.p(p,z))}
 unproject([sx,sy],z=0){
   const x=(sx-this.ox)/this.k, y=((sy-this.oy)/this.k+z*this.v)/this.e
   return [x*this.cs+y*this.sn,-x*this.sn+y*this.cs]
 }
 hit(p){
   for(let i=this.targets.length-1;i>=0;i--)if(ptIn(p,this.targets[i].poly))return this.targets[i].id
   return null
 }
 project(view,shape){
   this.top=view.mode==='two'
   this.camera(this.top?0:view.yaw,this.top?90:view.pitch)
   const s=shape.scale,P=shape.poly,outer=outside(P,170)
   let pts=outer.flatMap(a=>[this.raw(a,-200),this.raw(a,1800)])
   pts.push(this.raw([-41*s,0]),this.raw([-41*s,P[32][1]]),this.raw([P[32][0],P[32][1]+43*s]),this.raw([P[31][0],P[31][1]+43*s]),this.raw([P[2][0],-45*s]))
   const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x1=Math.min(...xs),y1=Math.min(...ys),x2=Math.max(...xs),y2=Math.max(...ys)
   const W=this.w,H=this.h,small=W<640,side=small?17:Math.min(50,W*.043),cap=small?54:Math.min(78,H*.094)
   this.k=Math.max(.004,Math.min((W-2*side)/(x2-x1),(H-cap*2)/(y2-y1)))*view.zoom
   this.ox=W*.5+view.px-(x1+x2)*this.k*.5
   this.oy=H*.5+view.py-(y1+y2)*this.k*.5
 }
 path(ps,close=true){
   const c=this.c;c.beginPath();c.moveTo(...ps[0])
   for(let i=1;i<ps.length;i++)c.lineTo(...ps[i])
   if(close)c.closePath()
 }
 poly(ps,fill,stroke=null,width=1){
   this.path(ps)
   if(fill){this.c.fillStyle=fill;this.c.fill()}
   if(stroke){this.c.strokeStyle=stroke;this.c.lineWidth=width;this.c.stroke()}
 }
 line(ps,color,width=1,dash=[]){
   const c=this.c;this.path(ps,false);c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;c.stroke();if(dash.length)c.setLineDash([])
 }
 dot(p,r,fill,stroke=null,sw=1){
   const c=this.c;c.beginPath();c.arc(...p,r,0,tau);c.fillStyle=fill;c.fill()
   if(stroke){c.strokeStyle=stroke;c.lineWidth=sw;c.stroke()}
 }
 grad(a,b,...colors){
   const g=this.c.createLinearGradient(...a,...b)
   colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));return g
 }
 shadow(points,blur,alpha=.25,x=0,y=0){
   const c=this.c;c.save()
   c.shadowBlur=Math.min(85,blur*this.dpr);c.shadowOffsetX=x*this.dpr;c.shadowOffsetY=y*this.dpr
   c.shadowColor='rgba(25,31,43,'+alpha+')'
   this.poly(points,'rgba(37,41,55,'+Math.min(.22,alpha)+')');c.restore()
 }
 face(a,b,z0,z1,col,edge=null,width=.5){
   const pts=[this.p(a,z0),this.p(b,z0),this.p(b,z1),this.p(a,z1)]
   this.poly(pts,Array.isArray(col)?this.grad(pts[0],pts[3],...col):col,edge,width)
 }
 prism(ps,z0,z1,top,side1,side2=side1,edge=null,sw=.45){
   if(!this.top)for(let i=0;i<ps.length;i++){
     const a=ps[i],b=ps[(i+1)%ps.length]
     if(this.raw(b)[0]-this.raw(a)[0]<-.00001)this.face(a,b,z0,z1,i%2===0?side1:side2,edge,sw)
   }
   this.poly(this.flat(ps,z1),top,edge,sw)
 }
 text(txt,p,fg,bg,size=13,angle=0,outline=null){
   const c=this.c;c.save();c.translate(...p);c.rotate(angle)
   c.textBaseline='middle';c.textAlign='center';c.font='600 '+size+'px Arial, "Malgun Gothic", sans-serif'
   const w=c.measureText(txt).width+16,h=size+10
   if(bg){
     c.beginPath();c.roundRect(-w/2,-h/2,w,h,Math.min(6,h/3));c.fillStyle=bg;c.fill()
     if(outline){c.lineWidth=1;c.strokeStyle=outline;c.stroke()}
   }
   c.fillStyle=fg;c.fillText(txt,0,1);c.restore()
 }
 drawGizmo(){
   if(!this.gizmo)return
   const g=this.gizmo.getContext('2d');g.setTransform(2,0,0,2,90,90);g.clearRect(-45,-45,90,90)
   const ax=[[this.cs,this.sn*this.e,'X','#d76c60',this.sn*this.v],[-this.sn,this.cs*this.e,'Y','#2c9e80',this.cs*this.v],[0,-this.v,'Z','#638fca',this.e]]
   g.lineCap='round';g.font='bold 10px Arial';g.textAlign='center';g.textBaseline='middle'
   for(const [x,y,n,col] of ax){
     g.beginPath();g.moveTo(-x*21,-y*21);g.lineTo(0,0);g.lineWidth=1.25;g.strokeStyle='#c2cdd3';g.stroke()
     g.beginPath();g.arc(-x*21,-y*21,2,0,tau);g.fillStyle='#acb8c0';g.fill()
   }
   for(const [x,y,n,col] of ax.sort((a,b)=>a[4]-b[4])){
     if(this.top&&n==='Z')continue
     g.beginPath();g.moveTo(0,0);g.lineTo(x*32,y*32);g.strokeStyle=col;g.lineWidth=2.1;g.stroke()
     g.beginPath();g.arc(x*32,y*32,8.5,0,tau);g.fillStyle=col;g.fill()
     g.fillStyle='white';g.fillText(n,x*32,y*32+1)
   }
   g.beginPath();g.arc(0,0,3,0,tau);g.fillStyle='#697782';g.fill()
 }
 floor(shape,o){
   const P=shape.poly,c=this.c,s=shape.scale,k=this.k,outer=outside(P,145)
   const base=this.flat(outer,-170)
   this.shadow(base,Math.min(27,k*320),.46,0,Math.min(18,k*185))
   this.shadow(base,6,.26,0,3)
   this.prism(outer,-185,0,'#dee0e2',['#9a9ea3','#bdc1c5'],['#8e949e','#aaafb6'],'#979fa5',.65)
   const ps=this.flat(P)
   this.poly(ps,this.grad(this.p([0,0]),this.p([P[30][0],P[32][1]]),...(this.top?['#fbfbf9','#fafbf9']:['#eae8e4','#f3f1ed','#e4e2de'])))
   c.save();this.path(ps);c.clip()
   if(o.grid){
     const step=k<.016?1000:500
     for(let x=0;x<=P[30][0]+s;x+=step)this.line([this.p([x,-40*s]),this.p([x,P[32][1]+s])],'#74818a40',.7)
     for(let y=-Math.ceil(40*s/step)*step;y<=P[32][1]+s;y+=step)this.line([this.p([-1,y]),this.p([P[30][0]+s,y])],'#74818a40',.7)
   }
   if(!this.top){
     for(let i=0;i<P.length;i++){
       if(i===2||i===5)continue
       const a=P[i],b=P[(i+1)%P.length],d=len(a,b),u=-(b[1]-a[1])/d,v=(b[0]-a[0])/d,t=this.p(a),end=this.p(shift(a,u*505,v*505))
       let opacity=this.tall(a,b)?'#30303b40':'#37354126'
       this.poly([t,this.p(b),this.p(shift(b,u*505,v*505)),end],this.grad(t,end,opacity,'#3839480c','#37354100'))
     }
     c.save();c.shadowColor='#2932436b';c.shadowBlur=100*k*this.dpr;this.poly(ps,null,'#524f5644',2.2);c.restore()
   }
   c.restore()
   if(o.doors)for(let poly of shape.doors){
     const points=this.flat(poly)
     this.poly(points,'#41988312')
     this.line([...points,points[0]],'#4f968f99',1,[3,4])
   }
   if(o.fixture){
     const a=this.flat(shape.fixture)
     this.shadow(a,6,.22);this.prism(shape.fixture,0,840,'#b3c5bd','#829b92','#709187','#647a71')
     this.text('고정',this.p(mix(shape.fixture[0],shape.fixture[2],.5),842),'#244037',null,11)
   }
 }
 tall(a,b){return !this.top && this.raw(b)[0]>this.raw(a)[0]+.02*len(a,b)}
 door(shape,i){
   const p=shape.poly,a=p[i],b=p[i+1],d=len(a,b),ang=Math.atan2(b[1]-a[1],b[0]-a[0])/rad
   const single=i===2
   const f=frame(...a,ang),r=single?d:d/2,dir=single?-1:1
   this.poly(this.flat(rect(f,d/2,-68,d,138)),'#d2d1ca','#929b9b',.6)
   for(let j=0;j<(single?1:2);j++){
     let arc=[]
     for(let t=0;t<=24;t++){let u=t/24*Math.PI/2;arc.push(this.p(f((j?d:0)+(j?-1:1)*Math.cos(u)*r,dir*Math.sin(u)*r)))}
     this.line(arc,'#6d8488',1.1,[4,3])
     const leaf=rect(f,j?d-10:10,dir*r/2,50,r)
     if(this.top){this.poly(this.flat(leaf),'#6b757b','#56616a',.65);continue}
     const h=this.tall(a,b)?1610:250
     this.prism(leaf,0,h,'#99a9ac','#849397',i===2?'#b2c1c4':'#b3c7c9ba','#73898c',.65)
     if(h>800){
       const l=j?d-10:10
       this.line([this.p(f(l,dir*40),60),this.p(f(l,dir*(r-40)),60)],'#748687',1.6)
       this.line([this.p(f(l,dir*(r-130)),635),this.p(f(l,dir*(r-130)),1020)],'#424f53',2)
     }
   }
 }
 wall(shape,i,outer){
   const P=shape.poly,a=P[i],b=P[(i+1)%P.length],mid=mix(a,b,.5),d=len(a,b)
   if(i===2||i===5){this.door(shape,i);return}
   const qa=outer[i],qb=outer[(i+1)%P.length],tall=this.tall(a,b),h=tall?1700:170
   const wall=[qa,qb,b,a],accent=i>=6&&i<=30
   if(this.top){
     this.poly(this.flat(wall),accent?'#75506f':'#65717a',accent?'#75506f':'#65717a',.65)
     return
   }
   const side=accent?['#674361','#96618d','#87547e']:i===33||i===31?['#c2bfbc','#dfdcd8','#d0cecb']:['#d2cec9','#eae7e1','#dedad6']
   this.prism(wall,0,h,tall?(accent?'#f6eef5':'#ffffff'):'#fafbfc',
     tall?side:['#b2bac2','#d1d6db'],tall?side:['#bac0c5','#d5d9df'],null)
   this.line([this.p(qa,h),this.p(qb,h)],'#9299a0',.9)
   this.line([this.p(a,h),this.p(b,h)],tall?'#aaacac':'#b5bdc4',.65)
   if(!tall)return
   this.face(a,b,0,82,'#828487')
   this.line([this.p(a,84),this.p(b,84)],'#bbbcc0',.65)
   if(i>=6&&i<30){
     if((i-6)%8>0&&(i-6)%8<7){
       this.face(a,b,405,1375,'#382d3e','#382d3e')
       this.face(a,b,460,1320,this.grad(this.p(a,460),this.p(b,1320),'#607381','#a7bcc2','#dce1e1'))
       if((i-6)%8===1|| (i-6)%8===4)this.line([this.p(a,425),this.p(a,1350)],'#493644',Math.max(1,this.k*38))
     }
   }else{
     const n=Math.ceil(d/975)
     for(let j=1;j<n;j++){
       const q=mix(a,b,j/n);this.line([this.p(q,82),this.p(q,h)],'#82838360',.65)
     }
     if(i===33 || i===0 || i===32){
       let from=mix(a,b,.15),to=mix(a,b,.85)
       this.face(from,to,500,1420,'#26292d','#54575a',1.1)
       this.face(mix(a,b,.17),mix(a,b,.83),548,1372,['#202735','#3c4654'])
     }
   }
   if(i===30){
     const f=frame(...mid,Math.atan2(b[1]-a[1],b[0]-a[0])/rad)
     for(let x of [-1070,1070]){
       this.line([this.p(f(x,100)),this.p(f(x,100),205)],'#34313b',2.8)
       this.line([this.p(f(x,40),40),this.p(f(x,242),40)],'#302e36',Math.max(1.3,this.k*42))
     }
     this.face(f(-1510,95),f(1510,95),125,1680,'#222532','#121822')
     this.face(f(-1450,96),f(1450,96),390,1620,['#c5c8df','#f3f3fa'])
     this.line([this.p(f(-1510,98),1680),this.p(f(1510,98),1680)],'#292734',2.3)
   }
 }
 deskShadow(d,showChair){
   const f=frame(d.x,d.y,d.a),k=this.k
   const a=this.flat(rect(f,0,0,956,760))
   this.shadow(a,125*k,.49,2*k,98*k)
   this.shadow(a,40*k,.37,0,20*k)
   if(showChair)this.shadow(this.flat(rect(f,0,601,415,390)),115*k,.35,0,k*22)
 }
 chair(f){
   const k=this.k,center=f(0,636)
   for(let j=0;j<5;j++){
     const a=j*tau/5,b=f(275*Math.cos(a),636+275*Math.sin(a))
     this.line([this.p(center,168),this.p(b,65)],'#72777b',Math.max(1.35,k*39))
     this.dot(this.p(b,35),Math.max(.8,k*31),'#2f333a')
   }
   this.line([this.p(center,109),this.p(center,405)],'#414249',Math.max(1.3,k*59))
   let ps=[]
   for(let i=0;i<4;i++) for(let j=0;j<=4;j++){
     let a=(i+j/4)*Math.PI*.5
     ps.push(f([158,-158,-158,158][i]+65*Math.cos(a),631+[136,136,-136,-136][i]+65*Math.sin(a)))
   }
   this.prism(ps,385,465,this.grad(this.p(f(0,451),465),this.p(f(0,815),465),'#5a6067','#282d34'),'#1b2026')
   for(let x of [-1,1]){
     this.line([this.p(f(x*205,690),410),this.p(f(x*242,690),627)],'#7c8388',Math.max(1,k*32))
     this.line([this.p(f(x*235,765),628),this.p(f(x*235,532),628)],'#2e3238',Math.max(1.3,k*49))
   }
   const back=[[-193,834],[-222,897],[-213,937],[-180,950],[180,950],[213,937],[222,897],[193,834]]
   const places=back.map(([x,z])=>this.p(f(x,878-64*(x/222)**2),z))
   const a=this.p(f(-183,811),506),b=this.p(f(183,811),506)
   this.poly([a,...places,b],this.grad(a,places[3],'#33373a','#545962','#33363d'),'#252b32',Math.max(1,k*26))
   this.line(places.slice(1,7),'#646a70',Math.max(.5,k*8))
 }
 workstation(d,chosen,hover,bad,o,thumb=false){
   const f=frame(d.x,d.y,d.a),k=this.k,desk=corners(d)
   const top=this.flat(desk,740),base=this.flat(desk)
   const col=bad?'#dc4d40':'#008977'
   const sel=chosen||bad,pc=o.pc,chairs=pc&&!this.top
   const box=(x,y,w,t,z0,z1,c1,c2,c3,border=null,sw=.4)=>this.prism(rect(f,x,y,w,t),z0,z1,c1,c2,c3,border,sw)
   const left=this.depth(f(0,1))<this.depth(f(0,0))
   if(chairs&&left)this.chair(f)
   if(!this.top){
     for(let x of [-400,400])for(let y of [-316,316]){
       this.line([this.p(f(x,y),45),this.p(f(x,y),95)],'#555961',Math.max(1,k*46))
       this.dot(this.p(f(x,y),35),k*36,'#3b3f45')
     }
     if(!left){
       box(0,-313,913,51,110,701,'#bebfc1','#888991','#8b9094')
       box(0,0,920,680,626,705,'#bfc1c3','#9e9fa1','#afb0af')
     }
     for(let x of [-456,456])box(x,0,31,735,75,706,'#e3e3e3','#aeafb0',['#bbbcc0','#ecebea'],'#abadb1')
     if(left){
       box(0,-348,906,40,74,703,'#d1d2d4',['#c3c5c7','#e1e1e0','#dadad9'],'#bbbdbe','#a1a3a3')
       this.line([this.p(f(-1,-370),87),this.p(f(-1,-370),689)],'#abadad',.58)
       this.dot(this.p(f(-49,-373),600),Math.max(.8,k*16),'#686e76')
     }
     box(0,0,969,755,680,718,'#c4c5c6','#a3a3a3','#aaabae')
     box(0,0,1000,800,703,740,'#fafaf9','#d4d4d4','#c1c3c3','#aaaeb0',.65)
   }else this.poly(top,'#fff','#778086',1.15)
   if(sel||hover)this.poly(top,bad?'#ffded7':chosen?'#a0ebd9':'#e0f7ef')
   if(pc){
     const p=this.p(f(0,-176),740)
     this.shadow(this.flat(rect(f,0,-160,534,117),742),k*65,.32,0,k*22)
     box(0,-170,271,213,742,754,'#454b51','#222830','#161d23')
     box(0,-213,67,54,746,1050,'#585961','#41454a','#1e242c')
     box(0,-215,583,48,836,1188,'#52565d','#252932','#15191e','#20272d',.5)
     if(!this.top&&!left){
       this.face(f(-276,-190),f(276,-190),869,1170,['#1d2633','#303947','#4a5562'])
       this.dot(this.p(f(252,-187),848),Math.max(.45,7*k),'#62dbcc')
     }
     if(!this.top&&left){
       box(0,-260,116,69,913,1066,'#30343c','#363a40','#252933')
       box(0,-246,57,48,752,1002,'#474b50','#323640','#202328')
     }
     box(-34,139,422,144,743,759,'#767b81','#484b50','#63646c')
     if(k>.037)for(let i=0;i<4;i++)this.line([this.p(f(-233,88+31*i),761),this.p(f(166,88+31*i),761)],'#c9cace',k*14)
     box(306,127,160,194,741,744,'#383e46','#2f3437','#242631')
     this.dot(this.p(f(302,106),760),Math.max(.8,k*38),'#737a80')
   }
   if(chairs&&!left)this.chair(f)
   if(!thumb){
     let hit=hull([...base,...top,...(pc?this.flat(rect(f,0,-215,585,54),1190):[])])
     this.targets.push({id:d.id,poly:hit})
   }
   if(sel||hover){
     this.poly(top,null,col,sel?2.2:1.3)
     if(!this.top&&sel){
       this.poly(base,bad?'#fa514018':'#00ac8b22',col,1.3)
       for(let i=0;i<4;i++)this.line([base[i],top[i]],col,1,[3,3])
     }
     if(sel)for(let a of top)this.dot(a,clamp(k*52,2,4.5),'#fff',col,1.55)
   }
 }
 dim(a,b,u,v,txt){
   const p=this.p(a),q=this.p(b),w=this.p(u),t=this.p(v),c='#6a7a82'
   const stretch=(m,n,l)=>mix(m,n,1+l/Math.max(1,len(m,n)))
   this.line([p,stretch(p,w,7)],'#92a1a9',.9)
   this.line([q,stretch(q,t,7)],'#92a1a9',.9)
   this.line([w,t],c,1.1)
   const theta=Math.atan2(t[1]-w[1],t[0]-w[0])
   for(const end of [w,t]){
     let x=Math.cos(theta-.85)*5.5,y=Math.sin(theta-.85)*5.5
     this.line([shift(end,-x,-y),shift(end,x,y)],c,1.4)
   }
   if(len(w,t)>76)this.text(txt,mix(w,t,.5),'#42545b','#ffffffef',this.w<600?11:13,Math.abs(theta)>Math.PI/2?theta+Math.PI:theta,'#d6dfe3')
 }
 drawScene(view,state,shape,ui={}){
   const c=this.c,P=shape.poly,s=shape.scale,o=state.opts
   this.targets=[];c.clearRect(0,0,this.w,this.h)
   if(ui.export){c.fillStyle='#f5f7f8';c.fillRect(0,0,this.w,this.h)}
   this.project(view,shape)
   this.floor(shape,o)
   const outer=outside(P,145)
   const indices=P.map((p,i)=>i).sort((a,b)=>this.depth(P[a])-this.depth(P[b]))
   const far=indices.filter(i=>this.tall(P[i],P[(i+1)%P.length]))
   for(const i of far)this.wall(shape,i,outer)
   const desks=state.desks.map(d=>ui.ghost?.id===d.id?ui.ghost:d).sort((a,b)=>this.depth([a.x,a.y])-this.depth([b.x,b.y]))
   for(let d of desks){
     if(!this.top)this.deskShadow(d,o.pc)
     else this.shadow(this.flat(corners(d)),5,.15,0,2)
   }
   if(this.top&&o.pc){
     for(let d of desks){
       const f=frame(d.x,d.y,d.a)
       const gap=rearGap(d,desks,shape,o),short=gap<479.5
       const color=short?'#cd5c4b':'#78848b'
       const ps=[]
       for(let i=0;i<4;i++)for(let j=0;j<=4;j++){
         let a=(i+j/4)*Math.PI*.5
         ps.push(this.p(f([149,-149,-149,149][i]+80*Math.cos(a),626+[118,118,-118,-118][i]+80*Math.sin(a))))
       }
       this.poly(ps,short?'#ef796025':'#dfe3e4',color,.85)
       const back=[]
       for(let i=-8;i<=8;i++)back.push(this.p(f(i*26,860-i*i*.8)))
       this.line(back,color,Math.max(1.6,this.k*55))
     }
   }
   for(let d of desks)this.workstation(d,d.id===ui.selected,d.id===ui.hover,ui.bad&&ui.ghost?.id===d.id,o)
   for(let i of indices)if(!far.includes(i))this.wall(shape,i,outer)
   if(this.top){
     const f=frame(...mix(P[30],P[31],.5),Math.atan2(P[31][1]-P[30][1],P[31][0]-P[30][0])/rad)
     this.line([this.p(f(-1450,32)),this.p(f(1450,32))],'#272f3b',4)
     this.text('스크린',this.p(f(0,400)),'#fff','#3c4250',11)
   }
   if(o.dims&&this.top&&ui.selected&&!ui.bad&&!ui.measure?.length){
     const d=desks.find(d=>d.id===ui.selected)
     if(d){
       const gap=rearGap(d,desks,shape,o),f=frame(d.x,d.y,d.a)
       const start=this.p(f(-367,407)),end=this.p(f(-367,400+gap))
       if(gap*this.k>12){
         this.line([start,end],'#008977',1.6,[3.3,3.3])
         this.dot(start,2.4,'#008977');this.dot(end,2.4,'#008977')
         if(gap*this.k>50)this.text(label(gap),mix(start,end,.5),'#006b5d','#edfff8',11,0,'#8dccbb')
       }
     }
   }
   if(o.dims){
     this.dim(P[1],P[32],[-40*s,0],[-40*s,P[32][1]],label(P[32][1]-P[1][1]))
     this.dim(P[32],P[31],[P[32][0],P[32][1]+41*s],[P[31][0],P[31][1]+41*s],label(len(P[31],P[32])))
   }
   for(let d of desks){
     const p=this.p([d.x,d.y],this.top?740:800)
     if(d.id===ui.selected&&!ui.export){
       let cap=Math.min(...this.flat(corners(d),740).map(a=>a[1]),...(o.pc?this.flat(rect(frame(d.x,d.y,d.a),0,-215,585,54),1190).map(a=>a[1]):[]))
       const colour=ui.bad?'#cc4635':'#007f6d'
       this.line([[p[0],cap],[p[0],cap-9]],colour,1.7)
       this.text('#'+pad(d.id),[p[0],cap-18],'#fff',colour,12)
     }else if(o.numbers)this.text(pad(d.id),p,'#223138','#ffffffee',clamp(260*this.k,10,14),0,'#c4cfcf')
   }
   if(ui.measure?.length){
     const [a,b]=ui.measure,from=this.p(a),to=b?this.p(b):null
     if(to){
       this.line([from,to],'#fff',4);this.line([from,to],'#009478',2)
       this.dot(to,4,'#fff','#009478',2)
       this.text(label(len(a,b)),shift(mix(from,to,.5),0,-21),'#fff','#007f6d',13)
     }
     this.dot(from,4,'#fff','#009478',2)
   }
   this.drawGizmo()
 }
 preview(){
   this.size(114,81,2);this.top=false;this.camera(-36,29);this.ox=55;this.oy=60;this.k=.0475
   const d={x:0,y:0,a:0,id:0}
   this.deskShadow(d,true);this.workstation(d,false,false,false,{pc:true},true)
 }
}
