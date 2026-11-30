/** The settings of a run, its results, and the browser session the checks share. */
const path = require('path')

const BASE = process.env.SHELL_QA_BASE || 'http://localhost:8000'
const SID = process.env.SHELL_QA_SID
const OUT =
  process.env.SHELL_QA_OUT || path.join(process.cwd(), 'shell-qa-screens')
const CHROME = process.env.SHELL_QA_CHROME || '/usr/bin/google-chrome'
const HOST = new URL(BASE).hostname

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const results = []

function record(id, name, pass, detail = '') {
  results.push({ id, name, pass, detail })
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${id}  ${name}${detail ? `  [${detail}]` : ''}`
  )
}

/** A browser session on the site and the things the checks do in it. */
class ShellQA {
  constructor(browser) {
    this.browser = browser
  }

  /** A fresh page (its own storage) on a CRM path. */
  async open(
    crmPath,
    {
      width = 1366,
      height = 651,
      theme = 'light',
      scale = 1,
      keepOnboarding = false,
    } = {}
  ) {
    const context = await this.browser.createBrowserContext()
    const page = await context.newPage()
    const mobile = width < 640
    await page.setCookie({ name: 'sid', value: SID, domain: HOST, path: '/' })
    await page.setViewport({
      width,
      height,
      deviceScaleFactor: scale,
      isMobile: mobile,
      hasTouch: mobile,
    })
    await page.evaluateOnNewDocument(
      (value) => localStorage.setItem('theme', value),
      theme
    )
    page.errors = []
    page.calls = []
    page.on('pageerror', (error) => page.errors.push(error.message))
    page.on('request', (request) => {
      const match = /\/api\/method\/pranera_crm\.[\w.]+/.exec(request.url())
      if (match) page.calls.push(match[0].split('.').pop())
    })
    await this.prepare(page)
    await page.goto(BASE + crmPath, {
      waitUntil: 'networkidle2',
      timeout: 90000,
    })
    await sleep(1200)
    if (!keepOnboarding) await this.closeOnboarding(page)
    return page
  }

  /**
   * Runs for each new page before it loads. It does nothing here. A caller can override
   * it, for example to serve the scripts of this checkout to a site that runs a release.
   */
  async prepare() {}

  /**
   * CRM's help card floats over every page in a new browser ("Getting started" for a new
   * user, "Help center" after): out of the pictures. Only its close (x) button is pressed.
   * Its other buttons skip onboarding steps.
   */
  async closeOnboarding(page) {
    await page.evaluate(() => {
      const card = [...document.querySelectorAll('.isolate > div.fixed')].find(
        (el) => /Getting started|Help center/.test(el.textContent)
      )
      const close = [...(card?.querySelectorAll('button') || [])].find(
        (button) =>
          !button.textContent.trim() &&
          /(feather|lucide)-x\b/.test(button.innerHTML)
      )
      close?.click()
    })
    await sleep(300)
  }

  shot(page, name) {
    return page.screenshot({ path: path.join(OUT, `${name}.png`) })
  }

  frame(page, part = '/deal_wizard/dashboard') {
    return page.frames().find((frame) => frame.url().includes(part))
  }

  async openDashboard(page) {
    await page.evaluate(() =>
      document
        .querySelector('[data-pranera="item"][data-key="dashboard"] a')
        .click()
    )
    await this.dashboardLoaded(page)
  }

  async dashboardLoaded(page) {
    await page.waitForFunction(
      () => {
        const frame = document.querySelector(
          '#pranera-panel iframe[data-pranera-page="dashboard"]'
        )
        return (
          frame &&
          !frame.hidden &&
          frame.contentDocument?.querySelector('main section')
        )
      },
      { timeout: 30000 }
    )
    await sleep(1200)
  }

  state(page) {
    return page.evaluate(() => {
      const panel = document.querySelector('#pranera-panel')
      const router =
        document.querySelector('#app').__vue_app__.config.globalProperties
          .$router
      return {
        url: location.pathname + location.search,
        route: router.currentRoute.value.name,
        title: document.title,
        shown: !!panel && !panel.hidden,
        active: [
          ...document.querySelectorAll(
            '[data-slot="sidebar-item"][data-state="active"]'
          ),
        ].map((item) => item.textContent.trim()),
      }
    })
  }

  /** Is the element the top-most thing at its own centre and corners (not covered, not clipped)? */
  onTop(page, selector) {
    return page.evaluate((sel) => {
      const el = document.querySelector(sel)
      if (!el) return { found: false }
      const box = el.getBoundingClientRect()
      // a little inside the corners: a dialog's are round
      const inset = Math.min(14, box.width / 4, box.height / 4)
      const points = [
        [box.left + box.width / 2, box.top + box.height / 2],
        [box.left + inset, box.top + inset],
        [box.right - inset, box.top + inset],
        [box.left + inset, box.bottom - inset],
        [box.right - inset, box.bottom - inset],
      ]
      const covered = points.filter(([x, y]) => {
        // a point outside the window is not covered: `inView` says the element is not whole
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false
        const top = document.elementFromPoint(x, y)
        return !top || !(el === top || el.contains(top))
      })
      const inView =
        box.left >= 0 &&
        box.top >= 0 &&
        box.right <= innerWidth + 1 &&
        box.bottom <= innerHeight + 1
      return {
        found: true,
        covered: covered.length,
        inView,
        box: [box.left, box.top, box.width, box.height].map(Math.round),
      }
    }, selector)
  }

  async userMenu(page, item) {
    await page.evaluate(() =>
      document.querySelector('[data-slot="sidebar"] button').click()
    )
    await sleep(500)
    if (!item) return
    await page.evaluate(
      (label) =>
        [...document.querySelectorAll('[role="menuitem"]')]
          .find((el) => el.textContent.trim() === label)
          .click(),
      item
    )
    await sleep(1200)
  }

  sidebarItem(page, label) {
    return page.evaluateHandle(
      (text) =>
        [...document.querySelectorAll('[data-slot="sidebar-item"]')]
          .find((item) => item.textContent.trim().startsWith(text))
          ?.querySelector('a,button'),
      label
    )
  }
}

const DASHBOARD = '/crm/deal-dashboard'
const DEALS = '/crm/deals/view/list'

module.exports = {
  BASE,
  SID,
  OUT,
  CHROME,
  HOST,
  DASHBOARD,
  DEALS,
  sleep,
  results,
  record,
  ShellQA,
}
