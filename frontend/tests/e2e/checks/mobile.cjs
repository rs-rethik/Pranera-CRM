/** CRM's mobile layout: its header, its menu, the pages on a phone. Run through ../shell-qa.cjs. */
const { record, sleep, DASHBOARD, DEALS } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// Mobile: CRM's own header and drawer
// ---------------------------------------------------------------------------- //

async function mobile(qa) {
  for (const theme of ['light', 'dark']) {
    const tag = theme === 'dark' ? '-dark' : ''
    const size = { width: 390, height: 844, theme }
    const native = await qa.open('/crm/dashboard', size)
    // CRM's page writes its title in the header bar once its own data is there
    await native
      .waitForSelector('#app-header header a', { timeout: 15000 })
      .catch(() => {})
    await qa.shot(native, `mobile-native-dashboard${tag}`)
    const bar = (page) =>
      page.evaluate(() => {
        const slot = document.querySelector('#app-header')
        const menu = slot.parentElement.querySelector('button')
        const title = slot.querySelector('header a')
        const box = (el) =>
          el &&
          (({ left, top, width, height }) =>
            [left, top, width, height].map(Math.round))(
            el.getBoundingClientRect()
          )
        const reachable = (el) => {
          const b = el.getBoundingClientRect()
          const top = document.elementFromPoint(
            b.left + b.width / 2,
            b.top + b.height / 2
          )
          return el === top || el.contains(top)
        }
        return {
          bar: box(slot.parentElement),
          menu: box(menu),
          menuReachable: !!menu && reachable(menu),
          title: box(title),
          text: title?.textContent.trim(),
        }
      })
    const nativeBar = await bar(native)
    await native.close()

    const page = await qa.open(DASHBOARD, size)
    await qa.dashboardLoaded(page)
    const ours = await bar(page)
    await qa.shot(page, `mobile-dashboard${tag}`)
    record(
      `mobile-header${tag}`,
      "CRM's mobile header shows, with its menu button and our title where CRM's is",
      ours.menuReachable &&
        ours.text === 'Deal Dashboard' &&
        JSON.stringify(ours.bar) === JSON.stringify(nativeBar.bar) &&
        JSON.stringify(ours.menu) === JSON.stringify(nativeBar.menu) &&
        ours.title[0] === nativeBar.title[0] &&
        ours.title[1] === nativeBar.title[1],
      JSON.stringify({ ours, native: nativeBar })
    )

    await page.tap('#app-header ~ *, #app-header').catch(() => {})
    await page.evaluate(() =>
      document
        .querySelector('#app-header')
        .parentElement.querySelector('button')
        .click()
    )
    await sleep(900)
    await qa.shot(page, `mobile-drawer${tag}`)
    const drawer = await page.evaluate(() => {
      const item = document.querySelector(
        '[data-pranera="item"][data-key="dashboard"]'
      )
      if (!item) return { item: false }
      const box = item.getBoundingClientRect()
      const top = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2
      )
      return {
        item: true,
        onTop: item.contains(top),
        active: item.dataset.state === 'active',
      }
    })
    record(
      `mobile-drawer${tag}`,
      "CRM's drawer opens above the dashboard and lists our item as the active one",
      drawer.item && drawer.onTop && drawer.active,
      JSON.stringify(drawer)
    )
    await page.evaluate(() =>
      document.querySelector('a[href^="/crm/deals"]').click()
    )
    await sleep(1500)
    let state = await qa.state(page)
    const drawerGone = await page.evaluate(
      () =>
        !document.querySelector('[data-slot="sidebar"]') ||
        document.querySelector('[data-slot="sidebar"]').getBoundingClientRect()
          .right <= 0
    )
    record(
      `mobile-leave${tag}`,
      'a drawer item leaves the dashboard and the drawer closes',
      state.route === 'Deals' && !state.shown,
      state.url
    )
    await page.evaluate(() =>
      document
        .querySelector('#app-header')
        .parentElement.querySelector('button')
        .click()
    )
    await sleep(900)
    await page.evaluate(() =>
      document
        .querySelector('[data-pranera="item"][data-key="dashboard"] a')
        .click()
    )
    await qa.dashboardLoaded(page)
    state = await qa.state(page)
    const closed = await page.evaluate(() => {
      const bar = document.querySelector('[data-slot="sidebar"]')
      return !bar || bar.getBoundingClientRect().right <= 0
    })
    record(
      `mobile-open${tag}`,
      'our item in the drawer opens the dashboard and the drawer closes by itself',
      state.shown && state.route === 'Pranera Deal Dashboard' && closed,
      JSON.stringify({
        url: state.url,
        drawerClosed: closed,
        before: drawerGone,
      })
    )

    // a list of the page on a phone
    await qa
      .frame(page)
      .evaluate(() => document.querySelector('main button.rounded-lg').click())
    await sleep(1200)
    await qa.shot(page, `mobile-dialog${tag}`)
    const dim = await page.evaluate(() => {
      const backdrop = document.querySelector('[data-pranera="backdrop"]')
      const menu = document
        .querySelector('#app-header')
        .parentElement.querySelector('button')
        .getBoundingClientRect()
      return (
        !!backdrop &&
        backdrop.hasAttribute('data-open') &&
        document.elementFromPoint(menu.left + 5, menu.top + 5) === backdrop
      )
    })
    record(
      `mobile-dialog${tag}`,
      "a list of the page dims CRM's mobile header too",
      dim
    )
    record(
      `mobile-errors${tag}`,
      'no script errors',
      page.errors.length === 0,
      page.errors.join(' | ').slice(0, 200)
    )
    await page.close()
  }
}

// A page with its own header (the Reports) is there in place of CRM's header bar, so on a
// phone it carries CRM's menu button itself.
async function mobileReports(qa) {
  /** CRM's menu button on one of its own pages at this width; null in its desktop layout. */
  const nativeMenuAt = async (width) => {
    const page = await qa.open(DEALS, { width, height: 844 })
    const found = await page.evaluate(() => {
      const button = document
        .querySelector('#app-header')
        .previousElementSibling?.querySelector('button')
      const box = button?.getBoundingClientRect()
      return {
        hasReports: document
          .querySelector('#app')
          .__vue_app__.config.globalProperties.$router.hasRoute(
            'Pranera Reports'
          ),
        menu: box && [box.left, box.top, box.width, box.height].map(Math.round),
      }
    })
    await page.close()
    return found
  }
  // 700 px: wider than the page's own phone layout, and narrower than CRM's desktop
  // layout in the builds that start it at 768 px
  for (const width of [390, 700]) {
    const { hasReports, menu: nativeMenu = null } = await nativeMenuAt(width)
    if (!hasReports) {
      console.log('SKIP  mobileReports  this site has no Reports pages')
      return
    }
    const page = await qa.open('/crm/pinned-reports', { width, height: 844 })
    await page.waitForFunction(
      () =>
        document
          .querySelector('#pranera-panel iframe[data-pranera-page="reports"]')
          ?.contentDocument?.querySelector('main header'),
      { timeout: 30000 }
    )
    await sleep(1000)
    const frame = qa.frame(page, '/deal_wizard/reports')
    const menu = await frame.evaluate(() => {
      const button = document.querySelector(
        'main header button[aria-label="Menu"]'
      )
      if (!button) return null
      const box = button.getBoundingClientRect()
      return [box.left, box.top, box.width, box.height].map(Math.round)
    })
    await qa.shot(page, `mobile-reports-${width}`)
    record(
      `mobile-reports-menu-${width}`,
      nativeMenu
        ? "the reports page has CRM's menu button, where CRM's pages have it"
        : 'CRM shows its sidebar at this width, so the reports page draws no menu button',
      JSON.stringify(menu) === JSON.stringify(nativeMenu),
      JSON.stringify({ ours: menu, native: nativeMenu })
    )
    if (!menu) {
      await page.close()
      continue
    }
    await (await frame.$('main header button[aria-label="Menu"]')).click()
    await sleep(900)
    const drawer = await page.evaluate(() => {
      const bar = document.querySelector('[data-slot="sidebar"]')
      if (!bar) return { open: false }
      const box = bar.getBoundingClientRect()
      const top = document.elementFromPoint(box.left + 30, box.top + 30)
      return {
        open: box.right > 0,
        onTop: bar.contains(top),
        ours: !!bar.querySelector('[data-pranera="label"]'),
      }
    })
    await qa.shot(page, `mobile-reports-drawer-${width}`)
    record(
      `mobile-reports-drawer-${width}`,
      "it opens CRM's menu, above the page, with our entries in it",
      drawer.open && drawer.onTop && drawer.ours,
      JSON.stringify(drawer)
    )
    await page.evaluate(() =>
      document
        .querySelector('[data-slot="sidebar"] a[href^="/crm/deals"]')
        .click()
    )
    await sleep(1500)
    const state = await qa.state(page)
    record(
      `mobile-reports-leave-${width}`,
      'an entry of the menu leaves the reports page',
      state.route === 'Deals' && !state.shown,
      state.url
    )
    record(
      `mobile-reports-errors-${width}`,
      'no script errors',
      page.errors.length === 0,
      page.errors.join(' | ').slice(0, 200)
    )
    await page.close()
  }
}

module.exports = { mobile, mobileReports }
