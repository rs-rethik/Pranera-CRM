/** The browser tab, CRM's sidebar and CRM's theme. Run through ../shell-qa.cjs. */
const { record, sleep, DASHBOARD, DEALS } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// Tab title and favicon
// ---------------------------------------------------------------------------- //

async function title(qa) {
  const page = await qa.open(DEALS)
  const favicon = () =>
    page.evaluate(() => document.querySelector('link[rel="icon"]').href)
  const nativeTitle = await page.title()
  const nativeIcon = await favicon()
  await qa.openDashboard(page)
  record(
    'title-open',
    'the tab says Deal Dashboard',
    (await page.title()) === 'Deal Dashboard',
    await page.title()
  )
  record(
    'title-favicon',
    "the favicon is the one CRM's pages show",
    (await favicon()) === nativeIcon,
    (await favicon()).slice(0, 80)
  )
  await page.reload({ waitUntil: 'networkidle2' })
  await qa.dashboardLoaded(page)
  record(
    'title-refresh',
    'the title is back after a hard refresh on the dashboard URL',
    (await page.title()) === 'Deal Dashboard',
    await page.title()
  )
  await page.goBack()
  await sleep(1500)
  record(
    'title-leave',
    "leaving gives the tab back to CRM's page",
    (await page.title()) === nativeTitle,
    `${await page.title()} (was ${nativeTitle})`
  )
  await page.goForward()
  await sleep(1500)
  record(
    'title-return',
    'coming back with Forward names the tab again',
    (await page.title()) === 'Deal Dashboard',
    await page.title()
  )
  await qa.shot(page, 'title-dashboard')
  await page.close()
}

// ---------------------------------------------------------------------------- //
// Sidebar: active item, collapse and expand, the tooltip of a collapsed item
// ---------------------------------------------------------------------------- //

async function sidebar(qa) {
  for (const theme of ['light', 'dark']) {
    const tag = theme === 'dark' ? '-dark' : ''
    const page = await qa.open(DASHBOARD, { theme })
    await qa.dashboardLoaded(page)
    let state = await qa.state(page)
    record(
      `sidebar-active${tag}`,
      'only the Deal Dashboard item is active',
      state.active.length === 1 && state.active[0] === 'Deal Dashboard',
      state.active.join(', ')
    )
    const fit = () =>
      page.evaluate(() => {
        const bar = document
          .querySelector('[data-slot="sidebar"]')
          .getBoundingClientRect()
        const panel = document
          .querySelector('#pranera-panel')
          .getBoundingClientRect()
        return {
          bar: Math.round(bar.width),
          left: Math.round(panel.left),
          right: Math.round(panel.right),
          view: innerWidth,
          sideways: document.documentElement.scrollWidth - innerWidth,
        }
      })
    const expanded = await fit()
    await (await qa.sidebarItem(page, 'Collapse')).click()
    await sleep(900)
    const collapsed = await fit()
    await qa.shot(page, `sidebar-collapsed${tag}`)
    const reflows = (box) =>
      box.right === box.view &&
      box.sideways <= 0 &&
      Math.abs(box.left - box.bar) <= 2
    record(
      `sidebar-collapse${tag}`,
      'collapsing reflows the page beside the sidebar, without overflow',
      reflows(expanded) && reflows(collapsed) && collapsed.bar < expanded.bar,
      JSON.stringify({ expanded, collapsed })
    )

    // the tooltip of our item against one of CRM's
    const tip = async (selector) => {
      await (await page.$(selector)).hover()
      await sleep(1000)
      return page.evaluate(() => {
        const bubble = document.querySelector(
          '[data-pranera="tooltip"] > div, [data-reka-popper-content-wrapper] [class*="shadow"]'
        )
        if (!bubble) return null
        const style = getComputedStyle(bubble)
        const box = bubble.getBoundingClientRect()
        const row =
          document.querySelector('[data-slot="sidebar-item"]:hover') || bubble
        const offset = Math.round(box.top - row.getBoundingClientRect().top) // the same place beside its own row
        return {
          text: bubble.textContent.trim(),
          background: style.backgroundColor,
          color: style.color,
          font: style.fontSize,
          radius: style.borderRadius,
          left: Math.round(box.left),
          height: Math.round(box.height),
          offset,
        }
      })
    }
    const native = await tip('a[href^="/crm/leads"]')
    await qa.shot(page, `sidebar-tooltip-native${tag}`)
    await page.mouse.move(700, 300)
    await sleep(400)
    const ours = await tip('[data-pranera="item"][data-key="dashboard"] a')
    await qa.shot(page, `sidebar-tooltip-ours${tag}`)
    const alike =
      !!native &&
      !!ours &&
      [
        'background',
        'color',
        'font',
        'radius',
        'left',
        'height',
        'offset',
      ].every((key) => native[key] === ours[key])
    record(
      `sidebar-tooltip${tag}`,
      "a collapsed item of ours has the same tooltip as CRM's",
      alike && ours.text === 'Deal Dashboard',
      JSON.stringify({ native, ours })
    )

    await (await qa.sidebarItem(page, '')).click().catch(() => {})
    await page.evaluate(() =>
      [...document.querySelectorAll('[data-slot="sidebar-item"]')]
        .pop()
        .querySelector('a,button')
        .click()
    )
    await sleep(900)
    record(
      `sidebar-expand${tag}`,
      'expanding reflows it back',
      reflows(await fit()) && (await fit()).bar === expanded.bar,
      JSON.stringify(await fit())
    )
    await page.close()
  }
}

// ---------------------------------------------------------------------------- //
// Theme, toast and the end of a session
// ---------------------------------------------------------------------------- //

async function theme(qa) {
  const page = await qa.open(`${DASHBOARD}?preset=this_year`)
  await qa.dashboardLoaded(page)
  const frame = qa.frame(page)
  const look = () =>
    frame.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      page: getComputedStyle(document.querySelector('main')).backgroundColor,
      axis:
        document.querySelector('main svg text')?.getAttribute('fill') ||
        getComputedStyle(
          document.querySelector('main svg text') || document.body
        ).fill,
    }))
  const light = await look()
  // what CRM's own switch does: the attribute on <html> and the stored choice
  await page.evaluate(() => {
    localStorage.setItem('theme', 'dark')
    document.documentElement.setAttribute('data-theme', 'dark')
  })
  await sleep(1200)
  const dark = await look()
  await qa.shot(page, 'theme-switched-to-dark')
  record(
    'theme-follow',
    "the dashboard follows CRM's switch to dark, charts included",
    dark.theme === 'dark' &&
      dark.page !== light.page &&
      dark.axis !== light.axis,
    JSON.stringify({ light, dark })
  )
  await page.evaluate(() => {
    localStorage.setItem('theme', 'light')
    document.documentElement.setAttribute('data-theme', 'light')
  })
  await sleep(1000)
  const back = await look()
  record(
    'theme-back',
    'and back to light',
    back.theme === 'light' &&
      back.page === light.page &&
      back.axis === light.axis,
    JSON.stringify(back)
  )
  await page.close()
}

module.exports = { title, sidebar, theme }
