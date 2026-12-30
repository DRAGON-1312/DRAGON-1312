// node scripts/generate.mjs [preview/calendar.json]
// Without a snapshot, use GitHub GraphQL with GITHUB_TOKEN, or the public calendar locally.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { layout, plan } from './route.mjs'
import { render } from './render.mjs'

const token = process.env.GITHUB_TOKEN
const user = 'DRAGON-1312'
const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']

async function calendar() {
  if (process.argv[2]) return JSON.parse(await readFile(process.argv[2], 'utf8'))
  if (!token && process.env.GITHUB_ACTIONS) throw Error('Missing GITHUB_TOKEN')
  const response = token
    ? await fetch('https://api.github.com/graphql', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: `{user(login:"${user}"){contributionsCollection{
          contributionCalendar{weeks{contributionDays{date contributionLevel}}}
        }}}` }), signal: AbortSignal.timeout(30000)
      })
    : await fetch(`https://github.com/users/${user}/contributions`, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw Error(`GitHub returned HTTP ${response.status}`)
  if (token) {
    const result = await response.json()
    if (result.errors) throw Error(result.errors.map(e => e.message).join(', '))
    return result.data.user.contributionsCollection.contributionCalendar.weeks
      .flatMap(w => w.contributionDays.map(d => ({ date: d.date, level: levels.indexOf(d.contributionLevel) })))
  }
  const tags = (await response.text()).match(/<td\b[^>]*data-date="[^"]+"[^>]*>/g) ?? []
  return tags.map(tag => ({
    date: tag.match(/data-date="([^"]+)"/)[1], level: Number(tag.match(/data-level="(\d)"/)?.[1])
  })).sort((a,b) => a.date.localeCompare(b.date))
}

const days = await calendar()
const grid = layout(days)
const flight = plan(grid)
const dir = process.env.GITHUB_ACTIONS ? 'dist' : 'preview'
await mkdir(dir, { recursive: true })
if (dir === 'preview' && !process.argv[2]) await writeFile('preview/calendar.json', JSON.stringify(days))
console.log(days[0].date, days.at(-1).date, flight.meals.length, 'active days', flight.seconds, 'seconds')
for (const theme of ['dark', 'light']) {
  const svg = render(grid, flight, theme)
  await writeFile(`${dir}/dragon-${theme}.svg`, svg)
  console.log(theme, Buffer.byteLength(svg), 'bytes')
}
