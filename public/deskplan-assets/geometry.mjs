// Floor plan coordinates are millimetres, +x to the right and +y down the drawing.
// The origin is the intersection of the left and upper inside-face reference lines.
const EPS = 1e-6
const trig = n => Math.abs(n) < 1e-12 ? 0 : n
const geometry = new WeakMap()

// Exact dimensions and the reference image arrive in the authenticated page.
export const plan = JSON.parse(document.getElementById('deskplan-room').textContent)
export function room(mm = plan.depth, reference = 'depth') {
  const pts = plan.points
  const units = reference === 'bottom' ? pts[31][0] - pts[32][0]
    : reference === 'top' ? pts[4][0] - pts[1][0] : pts[32][1] - pts[1][1]
  const scale = mm / units
  const scaled = ([x,y]) => [x*scale,y*scale]
  const poly = pts.map(scaled)
  const area = Math.abs(poly.reduce((sum, [x,y], i) => {
    const [bx,by] = poly[(i + 1) % poly.length]
    return sum + x*by - y*bx
  }, 0)) / 2e6
  function approach([x,y], [bx,by], depth) {
    const w = Math.hypot(bx-x, by-y)
    const dx = -(by-y) * depth / w, dy = (bx-x) * depth / w
    return [[x,y], [bx,by], [bx+dx,by+dy], [x+dx,y+dy]]
  }
  // The single door swings out. The double door gets a conservative full-width reserve.
  const doors = [approach(poly[2],poly[3],850), approach(poly[5],poly[6],Math.hypot(poly[6][0]-poly[5][0],poly[6][1]-poly[5][1])/2)]
  const fixture = plan.fixture.map(scaled)
  return {poly,scale,area,doors,fixture}
}

function box(x,y,c,s,w,h) {
  return {x,y,c,s,w,h,rx:Math.abs(c)*w + Math.abs(s)*h,ry:Math.abs(s)*w + Math.abs(c)*h}
}
function deskBox(d, pad = 0) {
  const a = (d.a || 0) * Math.PI/180
  return box(d.x,d.y,trig(Math.cos(a)),trig(Math.sin(a)),500+pad,400+pad)
}
function polygonBox([[x,y],[a,b],[u,v]]) {
  const w = Math.hypot(a-x,b-y)
  return box((x+u)/2,(y+v)/2,(a-x)/w,(b-y)/w,w/2,Math.hypot(u-a,v-b)/2)
}
function vertices({x,y,c,s,w,h}) {
  const u = w*c, v = w*s, p = h*s, q = h*c
  return [[x-u+p,y-v-q],[x+u+p,y+v-q],[x+u-p,y+v+q],[x-u-p,y-v+q]]
}
export function corners(d) { return vertices(deskBox(d)) }

function edges(poly) {
  return poly.map(([x,y],i) => {
    const [u,v] = poly[(i+1) % poly.length], dx = u-x, dy = v-y
    const len = Math.hypot(dx,dy)
    return {x,y,u,v,dx,dy,len,cx:(x+u)/2,cy:(y+v)/2}
  })
}
function data(shape) {
  let g = geometry.get(shape)
  if (!g) {
    g = {walls:edges(shape.poly), doors:shape.doors.map(polygonBox), fixture:polygonBox(shape.fixture)}
    geometry.set(shape,g)
  }
  return g
}

// Separating axes of both rectangles. Touching is allowed, penetration is not.
function overlap(a,b) {
  const x = a.x-b.x, y = a.y-b.y
  if (Math.abs(x) >= a.rx+b.rx-EPS || Math.abs(y) >= a.ry+b.ry-EPS) return false
  const cos = Math.abs(a.c*b.c+a.s*b.s), sin = Math.abs(a.s*b.c-a.c*b.s)
  return Math.abs(x*a.c+y*a.s) < a.w+cos*b.w+sin*b.h-EPS &&
         Math.abs(y*a.c-x*a.s) < a.h+sin*b.w+cos*b.h-EPS &&
         Math.abs(x*b.c+y*b.s) < b.w+cos*a.w+sin*a.h-EPS &&
         Math.abs(y*b.c-x*b.s) < b.h+sin*a.w+cos*a.h-EPS
}

// Centre containment plus an open-rectangle intersection test against every wall.
// A concave wall can cut through a desk even when all four corners are inside.
function outside(b,walls) {
  let inside = false
  for (const e of walls) {
    if ((e.y > b.y) !== (e.v > b.y) && e.x + (b.y-e.y) * e.dx/e.dy > b.x) inside = !inside
    const x = b.x-e.cx, y = b.y-e.cy
    if (Math.abs(x) >= b.rx+Math.abs(e.dx)/2-EPS || Math.abs(y) >= b.ry+Math.abs(e.dy)/2-EPS) continue
    const u = e.dx*b.c+e.dy*b.s, v = e.dy*b.c-e.dx*b.s
    if (Math.abs(x*b.c+y*b.s) < b.w+Math.abs(u)/2-EPS &&
        Math.abs(y*b.c-x*b.s) < b.h+Math.abs(v)/2-EPS &&
        Math.abs(x*e.dy-y*e.dx) < b.w*Math.abs(v)+b.h*Math.abs(u)-EPS*e.len) return true
  }
  return !inside
}
function blocked(b,g,options) {
  if (outside(b,g.walls)) return 'wall'
  if (options.doors !== false && g.doors.some(door => overlap(b,door))) return 'door'
  if (options.fixture && overlap(b,g.fixture)) return 'fixture'
  return null
}
export function conflict(d,desks,shape,options = {}) {
  if (!Number.isFinite(d.x) || !Number.isFinite(d.y) || !Number.isFinite(d.a ?? 0)) return 'wall'
  const b = deskBox(d)
  const problem = blocked(b,data(shape),options)
  if (problem) return problem
  for (const other of desks) if (other.id !== d.id && overlap(b,deskBox(other))) return 'desk'
  return null
}

function nearest(x,y,e) {
  const t = Math.max(0,Math.min(1,((x-e.x)*e.dx+(y-e.y)*e.dy)/(e.len*e.len)))
  const u = e.x+t*e.dx, v = e.y+t*e.dy
  return {x:u,y:v,r2:(x-u)**2+(y-v)**2}
}
function distance(a,b) {
  let min2 = Infinity
  for (const p of a) for (const q of b)
    min2 = Math.min(min2,nearest(p.x,p.y,q).r2,nearest(q.x,q.y,p).r2)
  return Math.sqrt(min2)
}
export function clearance(d,desks,shape,options = {}) {
  const b = deskBox(d), sides = edges(vertices(b)), walls = data(shape).walls
  const wall = outside(b,walls) ? 0 : distance(sides,walls)
  let desk = Infinity
  for (const other of desks) if (other.id !== d.id) {
    const o = deskBox(other)
    desk = Math.min(desk,overlap(b,o) ? 0 : distance(sides,edges(vertices(o))))
  }
  return {wall,desk}
}

// Inflate each wall segment and obstacle by the oriented footprint of a desk.
// A nearest valid centre must be on a resulting edge or at an edge intersection.
function inflated(poly, offsets) {
  const points = poly.flatMap(([x,y]) => offsets.map(([u,v]) => [x+u,y+v]))
    .sort((a,b) => a[0]-b[0] || a[1]-b[1])
  function chain(sequence) {
    const out = []
    for (const p of sequence) {
      while (out.length >= 2) {
        const a = out.at(-2), b = out.at(-1)
        if ((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]) > EPS) break
        out.pop()
      }
      out.push(p)
    }
    out.pop()
    return out
  }
  return edges(chain(points).concat(chain(points.reverse())))
}
export function freeSpot(d,desks,shape,options = {}) {
  if (conflict(d,desks,shape,options) === null) return {...d}
  const moving = deskBox({...d,x:0,y:0}), offsets = vertices(moving), g = data(shape)
  const base = g.walls.flatMap(e => inflated([[e.x,e.y],[e.u,e.v]],offsets))
  if (options.doors !== false) for (const door of shape.doors) base.push(...inflated(door,offsets))
  if (options.fixture) base.push(...inflated(shape.fixture,offsets))
  const others = desks.filter(o => o.id !== d.id)
  for (const pad of others.length ? [100,0] : [0]) {
    const obstacles = others.map(o => deskBox(o,pad))
    const segments = base.concat(obstacles.flatMap(b => inflated(vertices(b),offsets)))
    for (const e of segments) e.near = nearest(d.x,d.y,e)
    segments.sort((a,b) => a.near.r2-b.near.r2)
    let best = null, best2 = Infinity
    function consider(x,y) {
      const r2 = (x-d.x)**2+(y-d.y)**2
      if (r2 >= best2-EPS) return
      moving.x = x
      moving.y = y
      if (blocked(moving,g,options) || obstacles.some(o => overlap(moving,o))) return
      best2 = r2
      best = {...d,x,y}
    }
    for (let i = 0; i < segments.length; i++) {
      const e = segments[i]
      if (e.near.r2 >= best2-EPS) break
      consider(e.near.x,e.near.y)
      consider(e.x,e.y)
      consider(e.u,e.v)
      for (let j = 0; j < i; j++) {
        const f = segments[j]
        if (Math.abs(e.cx-f.cx) > (Math.abs(e.dx)+Math.abs(f.dx))/2+EPS ||
            Math.abs(e.cy-f.cy) > (Math.abs(e.dy)+Math.abs(f.dy))/2+EPS) continue
        const det = e.dx*f.dy-e.dy*f.dx
        if (Math.abs(det) < EPS) continue
        const x = f.x-e.x, y = f.y-e.y
        const t = (x*f.dy-y*f.dx)/det, u = (x*e.dy-y*e.dx)/det
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) consider(e.x+t*e.dx,e.y+t*e.dy)
      }
    }
    if (best) return best
  }
  return null
}

// Clear run behind the whole seating edge, up to a desk, wall or reserved area.
export function rearGap(d,desks,shape,options={}) {
  const {x,y,c,s,w,h}=deskBox(d), g=data(shape)
  const boxes=desks.filter(o=>o.id!==d.id).map(o=>deskBox(o))
  let lo=0, hi=shape.scale*1000
  for(let i=0;i<21;i++){
    const r=(lo+hi)/2
    const swept=box(x-s*r/2,y+c*r/2,c,s,w,h+r/2)
    if(blocked(swept,g,options)||boxes.some(o=>overlap(swept,o)))hi=r
    else lo=r
  }
  return lo
}

// Snap on geometry before considering grid increments. Absolute wall coordinates
// must not be rounded to multiples of the movement increment.
export function measurePoint(p,k,shape,desks,origin=null) {
 const limit=Math.min(260,8/k),lines=[...data(shape).walls,...desks.flatMap(d=>edges(corners(d)))]
 let vertex, closest, vd=limit**2, dist=limit**2
 for(let e of lines){
   const v=(e.x-p[0])**2+(e.y-p[1])**2
   if(v<vd){vd=v;vertex=[e.x,e.y]}
   const q=nearest(...p,e)
   if(q.r2<dist){dist=q.r2;closest={q,e}}
 }
 if(vertex)return vertex
 const align=([x,y])=>origin?[(Math.abs(x-origin[0])<limit?origin[0]:x),(Math.abs(y-origin[1])<limit?origin[1]:y)]:[x,y]
 if(!closest)return align(p.map(Math.round))
 const {q,e}=closest
 if(!origin)return [q.x,q.y]
 const a=align([q.x,q.y])
 if(Math.abs(e.dy)<EPS)return [clamp(a[0],Math.min(e.x,e.u),Math.max(e.x,e.u)),q.y]
 if(Math.abs(e.dx)<EPS)return [q.x,clamp(a[1],Math.min(e.y,e.v),Math.max(e.y,e.v))]
 return [q.x,q.y]
}
function clamp(x,a,b){return Math.min(Math.max(x,a),b)}

// An advisory search for enough space for a chair. Unlike conflict(), this
// also checks the seating edge of each existing desk. Never move existing desks.
export function withSeat(d,desks,shape,options){
 const g=data(shape)
 function extended(d,extra){
   const b=deskBox(d)
   return box(b.x-b.s*extra/2,b.y+b.c*extra/2,b.c,b.s,b.w,b.h+extra/2)
 }
 const others=desks.map(o=>extended(o,Math.min(500,rearGap(o,desks,shape,options))))
 function valid(d){
   const b=extended(d,500)
   return !blocked(b,g,options)&&!others.some(a=>overlap(a,b))
 }
 if(valid(d))return d
 const cx=Math.round(d.x/50)*50,cy=Math.round(d.y/50)*50
 for(let n=1;n<120;n++){
   for(let j=0;j<2*n;j++)for(let [u,v] of [[j-n,n],[n,n-j],[n-j,-n],[-n,j-n]]){
     let t={...d,x:cx+u*100,y:cy+v*100}
     if(valid(t))return t
   }
 }
 return null
}
