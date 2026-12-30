import { readFileSync } from 'node:fs'
import { height } from './route.mjs'

const head = readFileSync(new URL('../assets/dragon-head.svg', import.meta.url), 'utf8')
  .replace(/<\/?svg[^>]*>|<!--.*?-->/g, '').replace(/>\s+</g, '><').trim()
const palettes = {
  dark: ['#1c2633','#105483','#087cb9','#00b6ea','#60f7ff'],
  light: ['#e8eff5','#a1def7','#44bdeb','#0885cb','#0347a6']
}
const number = x => +x.toFixed(1)
const pair = p => p.map(number).join(' ')
const mid = (a,b) => [(a[0]+b[0])/2,(a[1]+b[1])/2]
const round = p => p.map(Math.round).join(' ')

// Quadratic splines along each side of a ribbon. Keep command counts
// constant so the SVG player can interpolate every point between poses.
function curve(points) {
  let d = 'M' + round(points[0]) + 'Q'
  for (let i = 1; i < points.length-1; i++) {
    d += round(points[i]) + ' ' + round(i === points.length-2 ? points.at(-1) : mid(points[i],points[i+1])) + ' '
  }
  return d.trim()
}

function pose(point, s) {
  const [x,y] = point(s)
  const angle = .9*Math.atan2(y-point(s-47)[1], x-point(s-47)[0])
  function spine(t) {
    // The longer the delay, the more the body cuts across the tightest turns.
    const k = Math.min(32, t*0.29)
    const a = mid(point(s-t-k), point(s-t+k))
    const b = mid(a,point(s-t))
    const w = Math.max(0, Math.min(1, (78-t)/40))
    return [(b[0]-x)*(1-w)-w*t*Math.cos(angle), (b[1]-y)*(1-w)-w*t*Math.sin(angle)]
  }
  const nodes = Array.from({length:19}, (_, i) => {
    const t = 30 + i*19
    const [u,v] = spine(t)
    const [a,b] = spine(t+8), [c,d] = spine(t-8)
    const norm = Math.hypot(c-a,d-b)
    return (offset,along=0) => [u+((b-d)*offset+(c-a)*along)/norm, v+((c-a)*offset+(d-b)*along)/norm]
  })
  const radius = i => 13 * (1-(i/18)**1.15)
  const side = k => nodes.map((node,i) => node(k*radius(i)))
  const ribbon = (top,bottom) => curve(top) + curve(bottom.reverse()).replace('M','L') + 'Z'
  const crest = []
  for (let i=1; i<=9; i+=2) {
    const h = radius(i)
    crest.push('M'+round(nodes[i](-h*.55))+'Q'+round(nodes[i](-h*1.45,-5))+' '+round(nodes[i+1](-h*1.44))+
      'T'+round(nodes[i+2](-h*1.97,-5))+'Q'+round(nodes[i+1](-h*.78,-4))+' '+round(nodes[i+1](-h*.4))+'Z')
  }
  return {
    pos: pair([x,y]), angle: number(angle*180/Math.PI),
    body: ribbon(side(-1),side(1)),
    belly: ribbon(side(-.05),side(.9)),
    line: curve(side(.52)),
    fins: crest.join(''),
    stream: curve(nodes.slice(9).map((node,i) => node(4+8*Math.sin(i*.82),-12))),
    thread: curve(nodes.slice(10).map((node,i) => node(-7-6*Math.sin(i*.9),-22)))
  }
}

export function render({ cells, width }, { point, length, meals, seconds }, theme) {
  const dark = theme === 'dark'
  const colors = palettes[theme]
  const count = Math.ceil(length/12)
  const frames = Array.from({length:count+1}, (_,i) => pose(point, i*length/count))
  const clock = `dur="${seconds}s" begin="-${(445*seconds/length).toFixed(3)}s" repeatCount="indefinite"`
  const values = name => frames.map(f => f[name]).join(';')
  const transform = (name,type) => `<animateTransform attributeName="transform" type="${type}" ${clock} values="${values(name)}"/>`
  const shape = (name,style) => `<path ${style} d="${frames[0][name]}"><animate attributeName="d" ${clock} values="${values(name)}"/></path>`
  const cellsSvg = cells.map(({x,y}) => `<use xlink:href="#tile" x="${x}" y="${y}"/>`).join('')
  const pickups = meals.map(({x,y,s,target,level}) => {
    // Regrow together while the mouth crosses the gap between the outer weeks.
    const t = d => +(d/length).toFixed(5)
    const times = `0;${t(s-32)};${t(s-19)};${t(s)};${t(length-42)};1`
    const home = pair([x,y])
    return `<g transform="translate(${home})">
<animateTransform attributeName="transform" type="translate" ${clock} keyTimes="${times}" values="${home};${home};${home};${pair(target)};${home};${home}"/>
<use xlink:href="#tile" fill="${colors[level]}">
<animateTransform attributeName="transform" type="scale" ${clock} keyTimes="${times}" values="1;1;1.12;.25;.25;1"/>
<animate attributeName="opacity" ${clock} keyTimes="${times}" values="1;1;1;0;0;1"/>
<animate attributeName="fill" ${clock} keyTimes="${times}" values="${colors[level]};${colors[level]};${dark?'#d0ffff':'#00dfff'};#00dfff;${colors[level]};${colors[level]}"/></use></g>`
  }).join('')
  const sparks = Array.from({length:14}, (_,i) => {
    const t = (i*0.061)%0.13
    const dur = (1+i%5*.14).toFixed(2)
    return `<circle r="${i%3===0?1.55:.9}" cx="${-41-i*3}" cy="${(i%2?1:-1)*(12+i%6*3)}" fill="${dark?'#83fcff':'#008bdf'}">
<animate attributeName="opacity" values="0;.95;0" dur="${dur}s" begin="-${number(10*t)}s" repeatCount="indefinite"/>
<animate attributeName="cx" by="-23" dur="${dur}s" begin="-${number(10*t)}s" repeatCount="indefinite"/></circle>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
<title>DRAGON-1312 · Contribution dragon</title>
<defs>
<rect id="tile" width="14" height="14" x="-7" y="-7" rx="3"/>
<linearGradient id="silver"><stop stop-color="#00cdff"/><stop offset=".35" stop-color="#6ff9ff"/><stop offset=".8" stop-color="#fff"/></linearGradient>
<linearGradient id="blue"><stop stop-color="#00eeff"/><stop offset=".45" stop-color="#007dea"/><stop offset="1" stop-color="#012f71"/></linearGradient>
<g id="dragon">
${transform('pos','translate')}
<g fill="none" stroke-linejoin="round" stroke-linecap="round">
${shape('stream','stroke="#008ffc" stroke-width="2"')}
${shape('thread','stroke="#0fcedf" stroke-width="1.4"')}
${shape('body',`fill="url(#silver)" stroke="${dark?'#1cdfff':'#0459a2'}" stroke-width="2"`)}
${shape('belly','fill="url(#blue)"')}
${shape('line','stroke="#5ffaff" stroke-width="1.4"')}
${shape('fins',`fill="url(#silver)" stroke="${dark?'#91ffff':'#1076b1'}" stroke-width=".8"`)}
</g>
<g>${transform('angle','rotate')}${sparks}${head}</g>
</g>
</defs>
<g fill="${colors[0]}">${cellsSvg}</g>
${pickups}
<use xlink:href="#dragon"/><use xlink:href="#dragon" x="-${width}"/><use xlink:href="#dragon" x="${width}"/>
</svg>\n`
}
