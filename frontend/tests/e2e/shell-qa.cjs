/**
 * App-shell QA for Pranera's pages inside Frappe CRM (pranera_crm/public/js/crm_shell).
 *
 * It drives a real browser against a running site and checks what unit tests cannot:
 * that CRM's menus, dialogs, panels and tooltips are above the Deal Dashboard, the tab
 * title, the sidebar, CRM's history, the keyboard and the layout at several widths.
 * It writes a screenshot per check, with the same state on CRM's own Deals page beside it.
 *
 * Not part of `yarn test`: it needs a site and puppeteer-core. Run it after a CRM or
 * frappe-ui upgrade, which is when the markup the shell depends on can change:
 *
 *   NODE_PATH=<dir with puppeteer-core>/node_modules \
 *   SHELL_QA_BASE=http://my.site:8000 SHELL_QA_SID=<sid cookie of a CRM user> \
 *   node tests/e2e/shell-qa.cjs [section,section...]
 *
 * It only reads. One check raises a CRM toast by saving the profile: that save is answered
 * in the browser and does not reach the server. SHELL_QA_RESOLVE maps a host name
 * ("MAP my.site 127.0.0.1").
 */
const puppeteer = require('puppeteer-core')
const fs = require('fs')
const path = require('path')
const qa = require('./lib/qa.cjs')

const { SID, OUT, CHROME, ShellQA, record, results } = qa
const ONLY = (process.argv[2] || '').split(',').filter(Boolean)

// the groups of checks, each a function of the browser session
const SECTIONS = {
  ...require('./checks/layers.cjs'),
  ...require('./checks/page-layers.cjs'),
  ...require('./checks/stacking.cjs'),
  ...require('./checks/layout.cjs'),
  ...require('./checks/chrome.cjs'),
  ...require('./checks/keyboard.cjs'),
  ...require('./checks/routing.cjs'),
  ...require('./checks/mobile.cjs'),
  ...require('./checks/reports.cjs'),
}

async function main() {
  if (!SID) throw new Error('SHELL_QA_SID is not set')
  fs.mkdirSync(OUT, { recursive: true })
  const args = ['--no-first-run']
  if (process.env.SHELL_QA_RESOLVE)
    args.push(`--host-resolver-rules=${process.env.SHELL_QA_RESOLVE}`)
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args,
  })
  const qa = new ShellQA(browser)
  for (const [name, section] of Object.entries(SECTIONS)) {
    if (ONLY.length && !ONLY.includes(name)) continue
    try {
      await section(qa)
    } catch (error) {
      record(
        name,
        'section ran to the end',
        false,
        String(error.message || error).slice(0, 300)
      )
    }
  }
  await browser.close()
  fs.writeFileSync(
    path.join(OUT, 'results.json'),
    JSON.stringify(withEarlierResults(), null, 1)
  )
  const failed = results.filter((result) => !result.pass)
  console.log(
    `\n${results.length - failed.length} passed, ${
      failed.length
    } failed. Screenshots: ${OUT}`
  )
  process.exitCode = failed.length ? 1 : 0
}

/**
 * results.json holds the last result of every check. A run of some sections replaces
 * their results and keeps those of the other sections. A full run starts the file again.
 */
function withEarlierResults() {
  const file = path.join(OUT, 'results.json')
  if (!ONLY.length || !fs.existsSync(file)) return results
  const fresh = new Set(results.map((result) => result.id))
  const earlier = JSON.parse(fs.readFileSync(file, 'utf8'))
  return [...earlier.filter((result) => !fresh.has(result.id)), ...results]
}

module.exports = { ...qa, SECTIONS }

if (require.main === module) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
