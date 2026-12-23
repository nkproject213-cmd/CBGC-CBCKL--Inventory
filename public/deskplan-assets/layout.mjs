import { conflict, clearance } from './geometry.mjs'

const EPS = 1e-6
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const centroid = poly => {
  let area = 0, cx = 0, cy = 0
  for (let i = 0; i < poly.length; ++i) {
    const [x,y] = poly[i], [u,v] = poly[(i+1)%poly.length], cross = x*v-y*u
    area += cross
    cx += (x+u)*cross
    cy += (y+v)*cross
  }
  return [cx/(3*area),cy/(3*area)]
}
function edges(poly) {
  return poly.map((p,i) => {
    let [x,y] = p, [u,v] = poly[(i+1)%poly.length]
    if (v < y) [x,y,u,v] = [u,v,x,y]
    return {x,y,u,v,k:v===y ? 0 : (u-x)/(v-y),nx:(u-x)/Math.hypot(u-x,v-y)}
  })
}

// Project a wall swept by a disk of radius m onto the x axis, within the
// horizontal strip covered by a desk. Its extremes are on a tangent or an end cap.
function span(e,lo,hi,m) {
  if (e.y >= hi+m-EPS || e.v <= lo-m+EPS) return null
  const left = clamp((e.k >= 0 ? lo : hi)-m*e.nx,e.y,e.v)
  const right = clamp((e.k >= 0 ? hi : lo)+m*e.nx,e.y,e.v)
  const dl = Math.max(0,lo-left,left-hi), dr = Math.max(0,lo-right,right-hi)
  const l = e.y===e.v ? Math.min(e.x,e.u) : e.x+(left-e.y)*e.k
  const r = e.y===e.v ? Math.max(e.x,e.u) : e.x+(right-e.y)*e.k
  return [l-Math.sqrt(Math.max(0,m*m-dl*dl)),r+Math.sqrt(Math.max(0,m*m-dr*dr))]
}

function intervals(y,hw,hh,walls,obstacles,margin) {
  const lo = y-hh, hi = y+hh, blocked = []
  for (const edge of walls) {
    const range = span(edge,lo,hi,margin)
    if (range) blocked.push(range)
  }
  for (const obstacle of obstacles) {
    let l = Infinity, r = -Infinity
    for (const e of obstacle) {
      const range = span(e,lo,hi,0)
      if (range) { l = Math.min(l,range[0]); r = Math.max(r,range[1]) }
    }
    if (l <= r) blocked.push([l,r])
  }
  blocked.sort((a,b) => a[0]-b[0])
  const gaps = []
  let end = -Infinity
  for (const [l,r] of blocked) {
    if (Number.isFinite(end) && l-end >= 2*hw-EPS) {
      const mid = (l+end)/2
      let inside = false
      for (const e of walls) if (e.y <= y && y < e.v && e.x+(y-e.y)*e.k > mid) inside = !inside
      if (inside) gaps.push([end+hw,l-hw])
    }
    end = Math.max(end,r)
  }
  return gaps
}
function offsets(count,step,aisle) {
  return Array.from({length:count},(_,i) => i*step+(i >= Math.ceil(count/2) ? aisle : 0))
}

// Sweep legal horizontal translations for all desks at each sampled vertical
// translation. Maximise the number of desks, then minimise the centre offset.
export function autoLayout(shape, options = {}, {cols,rows,dx=0,dy=0,a=0,margin=0,aisle=0} = {}) {
  if (![cols,rows].every(n => Number.isInteger(n) && n>=1 && n<=20) ||
      ![dx,dy,margin,aisle].every(n => Number.isFinite(n) && n>=0) ||
      ![0,90,180,270].includes(a)) return []
  const turned = a%180 !== 0, hw = turned ? 400 : 500, hh = turned ? 500 : 400
  const xs = offsets(cols,hw*2+dx,turned ? 0 : aisle)
  const ys = offsets(rows,hh*2+dy,turned ? aisle : 0)
  const [cx,cy] = centroid(shape.poly)
  const targetX = cx-xs.at(-1)/2, targetY = cy-ys.at(-1)/2
  const walls = edges(shape.poly), obstacles = []
  if (options.doors !== false) obstacles.push(...shape.doors.map(edges))
  if (options.fixture) obstacles.push(edges(shape.fixture))
  const minY = Math.min(...walls.map(e => e.y))+hh+margin
  const maxY = Math.max(...walls.map(e => e.v))-hh-margin
  if (maxY < minY-EPS) return []

  let best = null, count = 0, dist = Infinity
  const cache = new Map(), tested = new Set()
  function scan(y) {
    if (tested.has(y)) return
    tested.add(y)
    const y2 = (y-targetY)**2
    const possible = ys.filter(t => y+t >= minY-EPS && y+t <= maxY+EPS)
    if (!possible.length || possible.length*cols < count || (possible.length*cols === count && y2 >= dist)) return
    const events = []
    for (const t of possible) {
      const line = y+t
      let ranges = cache.get(line)
      if (!ranges) {
        ranges = intervals(line,hw,hh,walls,obstacles,margin)
        cache.set(line,ranges)
      }
      for (const [left,right] of ranges) for (const dx of xs) {
        const l = Math.ceil(left-dx-EPS), r = Math.floor(right-dx+EPS)
        // Integer millimetres allow a compact key with starts before ends at equal x.
        if (l <= r) events.push(2*l,2*r+1)
      }
    }
    events.sort((a,b) => a-b)
    let active = 0, previous
    for (const key of events) {
      const v = Math.floor(key/2)
      if (!(key & 1)) active++
      else {
        if (active >= count) {
          const x = clamp(Math.round(targetX),previous,v)
          const r2 = (x-targetX)**2+y2
          if (active > count || r2 < dist) {
            count = active
            best = {x,y}
            dist = r2
          }
        }
        active--
      }
      previous = v
    }
  }

  // Include all horizontal contact heights so a tight row fit is never missed.
  const candidates = new Set([Math.round(targetY)])
  const levels = [minY,maxY]
  for (const e of walls) if (e.y===e.v) levels.push(e.y+hh+margin,e.y-hh-margin)
  for (const obs of obstacles) levels.push(Math.min(...obs.map(e=>e.y))-hh,Math.max(...obs.map(e=>e.v))+hh)
  for (const t of ys) for (const level of levels) {
    candidates.add(Math.ceil(level-t-EPS))
    candidates.add(Math.floor(level-t+EPS))
  }
  const step = Math.max(40,Math.ceil((maxY-minY+ys.at(-1))/850))
  for (let y = Math.ceil(minY-ys.at(-1)); y <= maxY; y += step) candidates.add(y)
  const ordered = [...candidates].sort((a,b)=>Math.abs(a-targetY)-Math.abs(b-targetY))
  for (const y of ordered) {
    if (count === rows*cols && (y-targetY)**2 >= dist) break
    scan(y)
  }
  if (!best) return []
  for (let radius = step; radius > 0; radius = Math.floor(radius/8)) {
    const origin = best.y, inc = Math.max(1,Math.floor(radius/8))
    for (let i=inc; i<=radius; i+=inc) { scan(origin+i); scan(origin-i) }
  }
  const desks = []
  for (const y of ys) for (const x of xs) {
    const d = {x:best.x+x,y:best.y+y,a,id:desks.length+1}
    if (conflict(d,desks,shape,options) === null &&
        (margin===0 || clearance(d,[],shape,options).wall >= margin-EPS)) desks.push(d)
  }
  return desks
}
