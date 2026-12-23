import {plan,room,clearance,freeSpot,conflict,rearGap,measurePoint,withSeat} from './geometry.mjs'
import {autoLayout} from './layout.mjs'
import {Renderer,freshView} from './view.mjs'
const $=s=>document.getElementById(s),bind=(id,fn)=>$(id).addEventListener('click',fn)
const canvas=$('scene'),renderer=new Renderer(canvas,$('gizmo')),view=freshView()
const storage='inventory.deskplan.v1'
const clamp=(x,a,b)=>Math.min(b,Math.max(x,a))
const fmt=x=>Number.isFinite(x)?Math.round(x).toLocaleString('en-US')+' mm':'—'
const clone=x=>JSON.parse(JSON.stringify(x)),key=n=>String(n).padStart(2,'0')
const initialOpts={grid:true,dims:true,numbers:false,snap:true,doors:true,fixture:false,pc:true}
let config={cols:5,rows:4,dx:1100,dy:300,margin:450,aisle:850,a:90}
let shape=room()
const initial={name:'전산교육실',mm:plan.depth,ref:'depth',opts:initialOpts,desks:autoLayout(shape,initialOpts,config)}
initial.desks=initial.desks.map(d=>({...d,x:Math.round(d.x/50)*50,y:Math.round(d.y/50)*50}))
let state=clone(initial),selected=8,undo=[],redo=[],tool='pointer',measure=[],hover=null,drag=null,ghost=null,bad=null,raf=0,space=false
const current=()=>state.desks.find(d=>d.id===selected)
const errors={desk:'다른 책상과 겹쳐.',door:'출입구에 필요한 공간이야.',fixture:'왼쪽 고정물과 겹쳐.',wall:'벽 안쪽으로 이동해 줘.'}
function normalize(data){
 if(!data||typeof data.name!=='string'||!Array.isArray(data.desks)||data.desks.length>500||!['depth','bottom','top'].includes(data.ref)||!Number.isSafeInteger(data.mm)||data.mm<3000||data.mm>15000)throw Error('잘못된 배치안 형식')
 const opts={}
 for(let k of Object.keys(initialOpts))opts[k]=typeof data.opts?.[k]==='boolean'?data.opts[k]:initialOpts[k]
 const shape=room(data.mm,data.ref),desks=[]
 for(let {x,y,a,id} of data.desks){
   let d={x,y,a,id}
   if(!Number.isSafeInteger(id)||id<=0||id>100000||desks.some(b=>b.id===id)||!Number.isFinite(a)||a<0||a>=360||conflict(d,desks,shape,opts))throw Error('잘못된 책상 위치')
   desks.push(d)
 }
 return {opts,mm:data.mm,ref:data.ref,desks,name:data.name.slice(0,35)||'배치안'}
}
try{const a=localStorage.getItem(storage);if(a){state=normalize(JSON.parse(a));selected=state.desks.length===20&&state.desks.some(d=>d.id===8)?8:state.desks[0]?.id??null}}catch{}
shape=room(state.mm,state.ref)
function save(){
 try{localStorage.setItem(storage,JSON.stringify(state))}catch{$('saved').textContent='기기 저장 불가'}
}
function remember(){
 undo.push({state:clone(state),selected})
 if(undo.length>100)undo.shift()
 redo.length=0
}
function commit(fn){remember();fn();update();save()}
function history(from,to){
 if(!from.length)return
 stopDrag();toast("");to.push({state,selected});({state,selected}=from.pop())
 shape=room(state.mm,state.ref);measure=[];hover=null;update();save()
}
let toastTimer
function toast(msg,error=false,time=2300){
 const t=$('toast');clearTimeout(toastTimer);t.hidden=!msg;t.textContent=msg;t.classList.toggle('error',error)
 if(time)toastTimer=setTimeout(()=>{t.hidden=true},time)
}
function draw(){
 if(raf)return
 raf=requestAnimationFrame(()=>{raf=0;renderer.drawScene(view,state,shape,{selected,hover,measure,ghost,bad})})
}
function resize(){renderer.size(canvas.clientWidth,canvas.clientHeight,clamp(devicePixelRatio||1,1.5,3));draw()}
new ResizeObserver(resize).observe(canvas)
new Renderer($('preview')).preview()
function distances(){
 const d=ghost||current()
 if(!d)return
 const gap=clearance(d,state.desks,shape,state.opts)
 $('wall').value=fmt(gap.wall);$('neighbor').value=fmt(gap.desk)
 const rear=rearGap(d,state.desks,shape,state.opts)
 $('rear').value=fmt(rear);$('rear').classList.toggle('tight',rear<479.5&&state.opts.pc)
}
const toggles=['grid','dims','numbers','snap']
function update(){
 $('name').textContent=state.name
 $('count').textContent=state.desks.length+'개'
 $('area').textContent='약 '+shape.area.toFixed(1)+' m²'
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length
 $('reset').disabled=!state.desks.length
 const d=current()
 $('selectedPanel').hidden=$('tag').hidden=$('deselect').hidden=!d
 $('noSelection').hidden=!!d
 if(d){$('tag').textContent='#'+key(d.id);$('angle').value=d.a;distances()}
 for(let id of toggles)$(id).checked=state.opts[id]
 draw()
}
function pick(id){selected=id;update()}
function deselect(){hover=null;pick(null)}
function pickTool(t){
 tool=t;measure=[];hover=null
 for(let button of document.querySelectorAll('[data-tool]')){
   button.classList.toggle('on',button.dataset.tool===t)
   button.setAttribute('aria-pressed',button.dataset.tool===t)
 }
 if(tool==='measure'){setMode('two');toast('평면도에서 거리를 잴 두 지점을 선택해 줘.');deselect()}else toast('')
 cursor()
 draw()
}
function setMode(mode){
 if(mode==='three'&&tool==='measure')pickTool('pointer')
 if(view.mode!==mode){view.mode=mode;fit()}
 for(let id of ['three','two']){
   $(id).classList.toggle('on',mode===id);$(id).setAttribute('aria-pressed',mode===id)
 }
 $('dragtip').textContent=mode==='two'?'드래그로 이동':'드래그로 회전'
 $('axis').title=mode==='two'?'화면에 맞추기':'기본 시점으로 복귀'
 draw()
}
function fit(reset=false){
 const base=freshView()
 if(reset){view.yaw=base.yaw;view.pitch=base.pitch}
 view.px=view.py=0;view.zoom=1;$('percent').textContent='100%';draw()
}
function zoom(n,p){
 const z=view.zoom;view.zoom=clamp(n,.4,6)
 if(p){
   const q=view.zoom/z
   view.px=(view.px+renderer.w/2-p[0])*q+p[0]-renderer.w/2
   view.py=(view.py+renderer.h/2-p[1])*q+p[1]-renderer.h/2
 }else{view.px*=view.zoom/z;view.py*=view.zoom/z}
 $('percent').textContent=Math.round(view.zoom*100)+'%';draw()
}
function add(copy=false){
 pickTool('pointer')
 const orig=copy?current():null
 let id=1
 while(state.desks.some(d=>d.id===id))id++
 const start=orig?{...orig,id}:{id,x:Math.round(shape.poly[30][0]*.47/50)*50,y:Math.round(shape.poly[32][1]*.49/50)*50,a:config.a}
 let d=state.opts.pc?withSeat(start,state.desks,shape,state.opts):null
 if(!d)d=freeSpot(start,state.desks,shape,state.opts)
 if(!d&&!orig)d=freeSpot({...start,a:(start.a+90)%360},state.desks,shape,state.opts)
 if(!d)return toast('이 방향으로 책상을 더 놓을 공간이 없어.',true)
 commit(()=>{state.desks.push(d);selected=d.id})
 const [x,y]=renderer.p([d.x,d.y],740)
 if(x<40||x>renderer.w-40||y<60||y>renderer.h-40)fit()
}
function remove(){
 if(!current())return
 commit(()=>{state.desks=state.desks.filter(d=>d.id!==selected);selected=null;hover=null})
}
function changeDesk(patch){
 const d=current()
 if(!d)return
 const n={...d,...patch}
 const error=conflict(n,state.desks,shape,state.opts)
 if(error){toast(errors[error],true);$('angle').value=d.a;return}
 if(d.a===n.a&&d.x===n.x&&d.y===n.y){$('angle').value=d.a;return}
 commit(()=>Object.assign(d,n))
}
function rotate(delta){if(current())changeDesk({a:((current().a+delta)%360+360)%360})}
bind('undo',()=>history(undo,redo));bind('redo',()=>history(redo,undo));bind('deselect',deselect)
bind('rotate',()=>rotate(90));bind('more',()=>rotate(15));bind('less',()=>rotate(-15))
$('angle').onchange=e=>{if(current()&&e.target.value!=='')changeDesk({a:(Math.round(e.target.value*1)%360+360)%360});else update()}
$('angle').onkeydown=e=>{if(e.key==='Enter'||e.key==='Escape')e.target.blur()}
for(let id of toggles)$(id).onchange=()=>{state.opts[id]=$(id).checked;draw();save()}
bind('add',()=>add());bind('mobileAdd',()=>add());bind('copy',()=>add(true));bind('remove',remove)
bind('two',()=>setMode('two'));bind('three',()=>setMode('three'))
bind('axis',()=>fit(true));bind('fit',()=>fit());bind('percent',()=>fit())
bind('in',()=>zoom(view.zoom*1.2));bind('out',()=>zoom(view.zoom/1.2))
for(let btn of document.querySelectorAll('[data-tool]'))btn.onclick=()=>pickTool(btn.dataset.tool)
bind('collapse',()=>{const closed=document.querySelector('aside').classList.toggle('closed');$('collapse').ariaLabel=closed?'패널 열기':'패널 접기'})
const pos=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
const pointers=new Map()
function cursor(){
 canvas.style.cursor=drag?(drag.kind==='desk'?'move':'grabbing'):space?'grab':tool==='measure'?'crosshair':tool==='pointer'&&hover?'move':'grab'
}
function stopDrag(){
 drag=null;bad=null;ghost=null;pointers.clear();cursor();distances();draw()
}
function point(p){return measurePoint(renderer.unproject(p),renderer.k,shape,state.desks,lastMeasure?null:measure[0])}
let lastMeasure=false
canvas.onpointerdown=e=>{
 if($('modal').open)return
 const p=pos(e);pointers.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId)
 if(pointers.size>1){
   const [a,b]=Array.from(pointers.values())
   ghost=null;bad=null;drag={kind:'pinch',center:[(a[0]+b[0])/2,(a[1]+b[1])/2],dist:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))}
   draw();return
 }
 const pan=space||e.button!==0||tool==='pan'||e.shiftKey
 if(!pan&&tool==='measure'){
   if(!measure.length||lastMeasure){measure=[point(p)];lastMeasure=false}
   else {measure[1]=point(p);lastMeasure=true}
   toast('');draw();return
 }
 const id=pan?null:renderer.hit(p)
 if(id)pick(id)
 const kind=id?'desk':pan||view.mode==='two'?'pan':'orbit'
 drag={p,kind,id,before:{...view},first:renderer.unproject(p,740),moved:false,pan}
 cursor()
}
canvas.onpointermove=e=>{
 const p=pos(e)
 if(pointers.has(e.pointerId))pointers.set(e.pointerId,p)
 if(!drag){
   if(tool==='measure'&&measure.length&&!lastMeasure){measure[1]=point(p);draw()}
   const h=tool==='pointer'&&!space?renderer.hit(p):null
   if(h!==hover){hover=h;cursor();draw()}return
 }
 if(drag.kind==='pinch'){
   if(pointers.size<2)return
   const [a,b]=Array.from(pointers.values()),r=Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1])),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2]
   zoom(view.zoom*r/drag.dist,drag.center);view.px+=mid[0]-drag.center[0];view.py+=mid[1]-drag.center[1];drag.center=mid;drag.dist=r;return
 }
 const dx=p[0]-drag.p[0],dy=p[1]-drag.p[1]
 if(!drag.moved&&Math.hypot(dx,dy)<3)return
 drag.moved=true
 if(drag.kind==='desk'){
   const d=current()
   if(!d)return stopDrag()
   const pt=renderer.unproject(p,740),step=state.opts.snap&&!e.altKey?50:1
   const snap=n=>Math.round(n/step)*step
   ghost={...d,x:snap(d.x+pt[0]-drag.first[0]),y:snap(d.y+pt[1]-drag.first[1])}
   const err=conflict(ghost,state.desks,shape,state.opts)
   if(err!==bad){bad=err;toast(errors[bad]||'',!!bad,0)}
   distances()
 }else if(drag.kind==='orbit'){
   view.yaw=(drag.before.yaw+dx*.33)%360;view.pitch=clamp(drag.before.pitch+dy*.22,19,85)
 }else{view.px=drag.before.px+dx;view.py=drag.before.py+dy}
 draw()
}
canvas.onpointerup=e=>{
 pointers.delete(e.pointerId)
 if(!drag)return
 if(drag.kind==='desk'&&ghost){
   const end=ghost,err=bad;bad=null;ghost=null
   if(!err)changeDesk(end);else toast(errors[err]+' 원래 자리로 돌려놨어.',true)
 }else if(!drag.pan&&!drag.moved&&drag.kind!=='desk'&&drag.kind!=='pinch')deselect()
 stopDrag()
}
canvas.onpointercancel=stopDrag
canvas.onpointerleave=()=>{hover=null;draw()}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.addEventListener('wheel',e=>{e.preventDefault();if(!drag)zoom(view.zoom*Math.exp(-clamp(e.deltaY,-190,190)*.0016),pos(e))},{passive:false})
window.addEventListener('blur',()=>{space=false;stopDrag()})
window.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;cursor()}})
window.addEventListener('keydown',e=>{
 if($('modal').open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return
 const ctrl=e.ctrlKey||e.metaKey,k=e.key.toLowerCase()
 if(k==='escape'){stopDrag();pickTool('pointer');deselect();menu(false);return}
 if(drag)return
 if(ctrl){
   if(!['d','y','z','s'].includes(k))return
   e.preventDefault()
   if(k==='d'&&current())add(true)
   else if(k==='z'&&!e.shiftKey)history(undo,redo)
   else if(k==='y'||k==='z')history(redo,undo)
   else if(k==='s')$('json').click()
   return
 }
 if(e.altKey)return
 if(['arrowleft','arrowright','arrowup','arrowdown'].includes(k)&&current()){
   e.preventDefault();let d=current(),delta=e.shiftKey?100:state.opts.snap?50:10
   changeDesk({x:d.x+(k==='arrowleft'?-1:k==='arrowright'?1:0)*delta,y:d.y+(k==='arrowup'?-1:k==='arrowdown'?1:0)*delta})
 }else if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();space=true;cursor()}
 else if(k==='r')rotate(e.shiftKey?-90:90)
 else if(k==='delete'||k==='backspace'){e.preventDefault();remove()}
 else if(k==='f')fit()
 else if(k==='a')add()
 else if(['v','h','m'].includes(k))pickTool({v:'pointer',h:'pan',m:'measure'}[k])
 else if(k==='2'||k==='3')setMode(k==='2'?'two':'three')
 else if(k==='?')$('help').click()
})
const dlg=$('modal'),form=$('form')
function dialog(title,body,label,fn,kind=''){
 $('modalTitle').textContent=title;$('contents').innerHTML=body+'<div id="err" role="alert"></div>'
 $('apply').textContent=label||'확인';$('cancel').hidden=!fn;$('apply').classList.toggle('danger',kind==='danger')
 $('apply').disabled=false;dlg.classList.toggle('wide',kind==='wide')
 form.onsubmit=e=>{e.preventDefault();if(!fn||fn()!==false)dlg.close()}
 dlg.showModal()
}
bind('close',()=>dlg.close());bind('cancel',()=>dlg.close())
bind('nameBtn',()=>{
 dialog('배치안 이름','<label class="field">이름<input id="newName" maxlength="35" required></label>','저장',()=>{
   const name=$('newName').value.trim();if(!name)return false;commit(()=>{state.name=name})
 })
 $('newName').value=state.name;$('newName').select()
})
bind('reset',()=>{
 if(state.desks.length)dialog('책상 전체 비우기','현재 배치된 책상 '+state.desks.length+'개를 모두 치울까? 실행 취소로 되돌릴 수 있어.','전체 비우기',()=>{commit(()=>{state.desks=[];selected=null;hover=null})},'danger')
})
bind('plan',()=>{
 dialog('원본 도면과 산정 범위','<img id="planPic" alt="도면의 민트색 영역이 실내 바닥 면적을 나타냅니다."><p class="note">민트색은 원본 비율로 계산한 실내 바닥 전체야. 두 출입구의 점선은 문을 닫은 위치를 나타내. 벽 두께와 왼쪽 복도는 제외했어.</p>'+(state.mm!==plan.depth||state.ref!=='depth'?'<p class="note">이 그림은 최초 기준이야. 현재 배치의 면적은 약 '+shape.area.toFixed(1)+' m²야.</p>':''),'닫기',null,'wide')
 $('planPic').src='data:image/webp;base64,'+plan.image
})
bind('help',()=>{
 let rows=[['책상 선택 및 이동','클릭 후 드래그'],['3D 회전','빈 공간 드래그'],['화면 이동','우클릭 드래그'],['확대·축소','마우스 휠 / 두 손가락'],['평면도 / 3D 보기','2 / 3'],['책상 추가 / 회전','A / R'],['복제 / 삭제','Ctrl+D / Del'],['미세 이동 (도면 방향)','방향키'],['거리 측정 / 종료','M / Esc'],['실행 취소 / 다시 실행','Ctrl+Z / Ctrl+Y'],['화면에 맞추기','F']]
 dialog('사용법 및 단축키',rows.map(([a,b])=>'<div class="howto"><span>'+a+'</span><kbd>'+b+'</kbd></div>').join('')+'<p class="note">격자 간격은 500 mm, 맞춤 단위는 50 mm야. Alt를 누르고 끌면 맞춤이 잠시 해제돼. 측정할 때는 두 지점을 차례로 눌러 줘. 벽이나 책상 끝에 가까이 가면 해당 선에 맞춰 측정해.</p><p class="note">간격은 책상 모서리와 벽 또는 다른 책상 사이의 최단 거리야. 의자 쪽 여유 공간은 책상 전체 폭을 따라 뒤쪽 장애물까지 비어 있는 깊이야. 의자와 모니터, 스크린은 충돌 검사에서 제외해. 예시 의자 깊이 480 mm가 부족하면 평면도에서 붉게 표시해. 배치안은 이 브라우저에 저장돼.</p>')
})
const num=(id,text,value,min,max)=>'<label class="field">'+text+'<input id="'+id+'" type="number" inputmode="numeric" min="'+min+'" max="'+max+'" value="'+value+'" required></label>'
const sel=(id,title,opts,value)=>'<label class="field">'+title+'<select id="'+id+'">'+Object.entries(opts).map(([a,b])=>'<option value="'+a+'" '+(String(value)===a?'selected':'')+'>'+b+'</option>').join('')+'</select></label>'
const check=(id,name)=>'<label class="row">'+name+'<input class="toggle" type="checkbox" id="opt-'+id+'" '+(state.opts[id]?'checked':'')+'></label>'
bind('options',()=>{
 let html=sel('reference','축척 기준',{depth:'위아래 벽 안쪽 사이',bottom:'아래쪽 수평 벽 길이',top:'위쪽 수평 벽 길이 (문 포함)'},state.ref)
 html+=num('measureMM','기준 길이 (mm)',state.mm,3000,15000)+'<p class="note">원본 기준은 위아래 벽 사이 '+fmt(plan.depth)+'야. 다른 치수는 이미지 비율에 따른 추정치야.</p>'
 html+=check('doors','출입구 공간 비워두기')+check('fixture','왼쪽 녹색 사각형을 고정물로 처리')+check('pc','모니터와 의자 표시')
 html+='<p class="note">외여닫이문 앞은 850 mm, 양개문은 실내로 열리는 깊이만큼 비워 둬. 의자와 스크린은 참고용이야. 의자 쪽에 480 mm 미만이 남으면 평면도에서 경고색으로 표시해.</p>'
 dialog('도면 설정',html,'적용',()=>{
   const ref=$('reference').value,mm=+$('measureMM').value,next=room(mm,ref),ratio=next.scale/shape.scale
   const opts={...state.opts}
   for(const k of ['doors','fixture','pc'])opts[k]=$('opt-'+k).checked
   const list=state.desks.map(d=>({...d,x:d.x*ratio,y:d.y*ratio}))
   const invalid=list.filter(d=>conflict(d,list,next,opts))
   if(invalid.length){$('err').textContent='이 설정에서는 책상 '+invalid.slice(0,4).map(d=>'#'+key(d.id)).join(', ')+(invalid.length>4?' 외 '+(invalid.length-4)+'개':'')+'의 위치가 겹쳐. 먼저 옮기거나 비워 줘.';return false}
   commit(()=>{state={...state,mm,ref,desks:list,opts};shape=next;measure=[];fit()})
 })
})
bind('auto',()=>{
 const n=(k,t,small=false)=>num('auto-'+k,t,config[k],small?1:0,small?20:5000)
 const pair=(a,b)=>'<div class="pair">'+a+b+'</div>'
 let html=sel('face','바라보는 방향 (평면도 기준)',{90:'오른쪽 · 스크린 방향',180:'아래쪽',270:'왼쪽',0:'위쪽'},config.a)
 html+=pair(n('cols','가로 개수',true),n('rows','세로 개수',true))+pair(n('dx','가로 간격 (mm)'),n('dy','세로 간격 (mm)'))+pair(n('aisle','중앙 통로 추가 (mm)'),n('margin','최소 벽 간격 (mm)'))
 html+='<div class="callout" id="result" aria-live="polite"></div><p class="note" id="autoNote"></p><p class="note">간격은 책상 끝에서 다음 책상 끝까지의 빈 공간이야. 적용하면 기존 배치를 교체해. 실행 취소로 되돌릴 수 있어.</p>'
 let desks=[],next={}
 const calculate=()=>{
   if(!form.checkValidity()){$('result').textContent='입력 범위를 확인해 줘.';$('apply').disabled=true;return}
   next={a:+$('face').value}
   for(const k of ['cols','rows','dx','dy','margin','aisle'])next[k]=+$('auto-'+k).value
   desks=autoLayout(shape,state.opts,next)
   const target=next.cols*next.rows
   $('result').textContent='요청 '+target+'개 중 '+desks.length+'개 배치 가능'
   $('apply').disabled=!desks.length
   $('apply').textContent=desks.length?desks.length+'개 배치':'배치 불가'
   $('autoNote').textContent=(desks.length!==target?'벽이나 출입구에 걸리는 자리는 제외했어. ':'')+(next.a%180?'위아래 두 그룹 사이':'좌우 두 그룹 사이')+'에 중앙 통로 폭을 더해. 의자 공간은 간격에 직접 반영해 줘.'
 }
 dialog('자동 배치',html,'배치',()=>{
   calculate();if(!desks.length)return false
   config=next;pickTool('pointer')
   commit(()=>{state.desks=desks;selected=null;hover=null;fit()})
   toast(desks.length+'개를 배치했어.')
 })
 $('contents').oninput=calculate;dlg.addEventListener('close',()=>{$('contents').oninput=null},{once:true});calculate()
})
function menu(on){$('fileMenu').hidden=!on;$('fileBtn').setAttribute('aria-expanded',on)}
bind('fileBtn',()=>menu($('fileMenu').hidden))
document.addEventListener('click',e=>{if(!e.target.closest('.anchored'))menu(false)})
function download(blob,ext){
 menu(false)
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=state.name.replace(/[^a-zA-Z0-9가-힣 _-]/g,'_')+'_'+state.desks.length+'개.'+ext
 document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
bind('json',()=>download(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),'json'))
bind('png',()=>{
 const shot=document.createElement('canvas'),r=new Renderer(shot)
 r.size(1600,1100,1.5)
 r.drawScene({...view,px:0,py:0,zoom:1},state,shape,{export:true,measure})
 r.text(state.name+'   ·   '+state.desks.length+'개   ·   1,000 × 800 mm   ·   약 '+shape.area.toFixed(1)+' m²',[800,1055],'#243433',null,20)
 shot.toBlob(blob=>download(blob,'png'))
})
bind('open',()=>{menu(false);$('upload').click()})
$('upload').onchange=async e=>{
 try{
   const file=e.target.files[0];if(!file)return
   if(file.size>1e6)throw Error()
   const data=normalize(JSON.parse(await file.text()))
   dialog('배치안 불러오기','저장된 책상 '+data.desks.length+'개와 도면 설정으로 현재 배치를 바꿀까?','불러오기',()=>{
     commit(()=>{state=data;shape=room(data.mm,data.ref);selected=null;hover=null;measure=[];fit(true)})
   })
 }catch{toast('이 배치안을 읽을 수 없어. 저장한 JSON 파일을 확인해 줘.',true,3500)}
 finally{e.target.value=''}
}
// A restored tab must pass the administrator check again.
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
resize();setMode('three');pickTool('pointer');update();save()
