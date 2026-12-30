import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { layout, plan, height } from './route.mjs'
import { render } from './render.mjs'

function year(size, level) {
  return Array.from({length:size}, (_,i) => ({
    date: new Date(Date.UTC(2025,11,28+i)).toISOString().slice(0,10),
    level: level(i)
  }))
}

test('failed GitHub requests leave both previous animations intact', t => {
  const cwd = mkdtempSync('preview/test-')
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(join(cwd, 'dist'))
  const files = ['dark', 'light'].map(theme => join(cwd, 'dist', 'dragon-' + theme + '.svg'))
  for (const file of files) writeFileSync(file, 'previous animation')

  const generator = new URL('./generate.mjs', import.meta.url).href
  for (const [response, expected] of [
    ['new Response(null, { status: 503 })', /HTTP 503/],
    ['Response.json({ errors: [{ message: "rate limited" }] })', /rate limited/],
    ['Response.json({ data: { user: { contributionsCollection: { contributionCalendar: { weeks: [] } } } } })', /Incomplete calendar/]
  ]) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e',
      `globalThis.fetch = async () => ${response}; await import(${JSON.stringify(generator)})`
    ], {
      cwd, encoding: 'utf8',
      env: { ...process.env, GITHUB_ACTIONS: 'true', GITHUB_TOKEN: 'mock' }
    })
    assert.equal(result.status, 1)
    assert.match(result.stderr, expected)
    for (const file of files) assert.equal(readFileSync(file, 'utf8'), 'previous animation')
  }
})

test('calendar starts on the right weekday and excludes future days', () => {
  const days = year(368, () => 0)
  const grid = layout(days.slice(1))
  assert.deepEqual(grid.cells[0], { x: 36, y: 108, level: 0 })
  assert.deepEqual(grid.cells.at(-1), { x: grid.width-36, y: 144, level: 0 })
  assert.throws(() => layout(days.slice(10)))
  assert.throws(() => layout([...days, days.at(-1)]))
  assert.throws(() => layout(year(366, () => -1)))
})

for (const [name, level] of [
  ['empty', () => 0],
  ['sparse', i => i%31 === 0 ? 4 : 0],
  ['dense', i => 1+i%4]
]) {
  test(`${name} calendar has a continuous loop and one pickup per active cell`, () => {
    const grid = layout(year(371, level))
    const { point, length, meals } = plan(grid)
    const active = grid.cells.filter(c => c.level)
    assert.deepEqual(meals.map(({x,y,level}) => ({x,y,level})), active)
    for (const {s, target} of meals) {
      assert.ok(s > 32 && s < length-42)
      assert.deepEqual(point(s), target)
    }
    for (let s = -400; s < length; s+=4) {
      const [x,y] = point(s)
      const [u,v] = point(s+length)
      assert.ok(y > 0 && y < height && Math.abs(y-v) < 1e-6)
      assert.ok(Math.abs(u-x-grid.width) < 1e-6)
      assert.ok(point(s+4)[0] > x)
    }
  })
}

test('standalone SVGs have valid timing, internal references and a bounded size', () => {
  const grid = layout(year(371, i => 1+i%4))
  const flight = plan(grid)
  for (const theme of ['dark','light']) {
    const svg = render(grid, flight, theme)
    assert.doesNotMatch(svg, /NaN|Infinity|undefined|<script|<image|foreignObject|href="(?!#)/)
    assert.ok(Buffer.byteLength(svg) < 750000)
    for (const [,id] of svg.matchAll(/(?:href="#|url\(#)([\w-]+)/g)) {
      assert.ok(svg.includes(`id="${id}"`))
    }
    for (const [,times,values] of svg.matchAll(/keyTimes="([^"]+)" values="([^"]+)"/g)) {
      const keys = times.split(';').map(Number)
      assert.equal(keys.length, values.split(';').length)
      assert.equal(keys[0], 0)
      assert.equal(keys.at(-1), 1)
      assert.ok(keys.every((t,i) => !i || t > keys[i-1]))
    }
    for (const [,paths] of svg.matchAll(/attributeName="d"[^>]*values="([^"]+)"/g)) {
      const commands = paths.split(';').map(d => d.replace(/[^a-z]/gi,''))
      assert.equal(new Set(commands).size, 1)
    }
  }
})
