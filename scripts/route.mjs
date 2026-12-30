const pitch = 18
export const height = 288

export function layout(days) {
  if (!Array.isArray(days) || days.length < 365 || days.length > 371) throw Error('Incomplete calendar')
  const offset = new Date(days[0].date).getUTCDay()
  const cells = days.map(({ date, level }, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        (i && Date.parse(date) - Date.parse(days[i-1].date) !== 86400000) ||
        !Number.isInteger(level) || level < 0 || level > 4) throw Error('Invalid calendar day ' + date)
    return { x: (2 + Math.floor((i+offset)/7))*pitch, y: 90 + (i+offset)%7*pitch, level }
  })
  return { cells, width: cells.at(-1).x + 36 }
}

// Adapt snk's nearest-cell and color priorities to a continuous flight.
// https://github.com/Platane/snk/tree/main/packages/solver
// A node is a possible crest/trough. Dynamic programming minimizes the cost
// of a full crossing, penalizing far misses more than small course changes.
// Horizontal tangents at both ends of each arc keep the joints smooth.
function wave(width, active) {
  const start = { x: 0, y: 198, cost: 0 }
  const nodes = [start]
  for (let x = 72; x <= width; x += pitch) {
    for (const y of x === width ? [198] : [81,99,117,171,189,207]) {
      const next = { x, y, cost: Infinity }
      for (const prev of nodes) {
        const span = x - prev.x
        if (span < 72 || span > 162 || (y < 144) === (prev.y < 144)) continue
        const rise = y - prev.y
        const arc = Array.from({ length: span/3+1 }, (_, i) =>
          [prev.x + 3*i, prev.y + rise * (1-Math.cos(Math.PI*3*i/span))/2])
        let cost = prev.cost + 2 + ((span-108)/27)**2 + ((Math.abs(rise)-108)/26)**2
        for (const cell of active) {
          if (cell.x <= prev.x || cell.x > x) continue
          let d2 = Infinity
          for (const [ax,ay] of arc) d2 = Math.min(d2, (ax-cell.x)**2 + (ay-cell.y)**2)
          cost += d2 * (1.2 - 0.1*cell.level) / 210 + Math.max(0, Math.sqrt(d2)-26)**2/16
        }
        if (cost < next.cost) Object.assign(next, { cost, prev, arc })
      }
      if (next.prev) nodes.push(next)
    }
  }
  const path = []
  for (let node = nodes.at(-1); node.prev; node = node.prev) path.unshift(...node.arc.slice(1))
  return [[0, start.y], ...path]
}

export function plan({width, cells}) {
  const active = cells.filter(c => c.level)
  const path = wave(width, active)
  // Arc length is the shared clock for jaws, spine, tail and cell pickups.
  let length = 0
  const distances = path.map(([x,y], i) => {
    if (i) length += Math.hypot(x-path[i-1][0], y-path[i-1][1])
    return length
  })
  function point(s) {
    const lap = Math.floor(s/length)
    s -= lap*length
    let lo = 0, hi = path.length-1
    while (hi-lo > 1) {
      const mid = (lo+hi) >> 1
      if (distances[mid] <= s) lo = mid
      else hi = mid
    }
    const t = (s-distances[lo])/(distances[hi]-distances[lo])
    return [0,1].map(k => path[lo][k]*(1-t) + path[hi][k]*t + (k ? 0 : width*lap))
  }
  const meals = active.map(cell => {
    let best = Infinity, index = 0
    path.forEach(([x,y], i) => {
      // Leave time for anticipation and regrowth even when the nearest
      // point for a corner cell falls inside the wraparound margin.
      if (distances[i] <= 33 || distances[i] >= length-45) return
      const d = Math.hypot(x-cell.x, y-cell.y)
      if (d < best) { best = d; index = i }
    })
    return { ...cell, s: distances[index], target: path[index] }
  })
  return { point, length, meals, seconds: +(length/94).toFixed(2) }
}
