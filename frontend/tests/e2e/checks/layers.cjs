/** What CRM opens above the page: menus, dialogs, panels, the command palette, toasts. Run through ../shell-qa.cjs. */
const { record, sleep, DASHBOARD, DEALS } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// Layers: everything CRM opens is above the dashboard, and closes as on a CRM page
// ---------------------------------------------------------------------------- //

async function layers(qa) {
  for (const theme of ['light', 'dark']) {
    const tag = theme === 'dark' ? '-dark' : ''
    const submenus = {}
    for (const [where, start] of [
      ['dashboard', DASHBOARD],
      ['native', DEALS],
    ]) {
      const page = await qa.open(start, { theme })
      if (where === 'dashboard') await qa.dashboardLoaded(page)
      const id = (name) => `layers-${name}-${where}${tag}`

      await qa.userMenu(page)
      let top = await qa.onTop(page, '[role="menu"]')
      await qa.shot(page, id('user-menu'))
      record(
        id('user-menu'),
        'user menu is on top and whole',
        top.found && !top.covered && top.inView,
        JSON.stringify(top)
      )
      await page.keyboard.press('Escape')
      await sleep(400)
      record(
        id('user-menu-esc'),
        'Esc closes the menu and the page stays',
        !(await page.$('[role="menu"]')) &&
          (where === 'native' || (await qa.state(page)).shown)
      )

      // the Apps submenu opens sideways, over the page
      await qa.userMenu(page)
      const apps = await page.evaluateHandle(() =>
        [...document.querySelectorAll('[role="menuitem"]')].find(
          (el) => el.textContent.trim() === 'Apps'
        )
      )
      if (apps.asElement()) {
        await apps.asElement().hover()
        await sleep(700)
        await page.evaluate(() => {
          const menus = document.querySelectorAll('[role="menu"]')
          if (menus.length > 1) menus[menus.length - 1].dataset.qa = 'submenu'
        })
        top = await qa.onTop(page, '[data-qa="submenu"]')
        await qa.shot(page, id('apps-submenu'))
        // with many apps the list is taller than the window, on CRM's own pages too:
        // what matters is that the page does not cover it, and that it is where CRM puts it
        submenus[where] = JSON.stringify(top.box)
        record(
          id('apps-submenu'),
          "the Apps submenu opens over the page, on top, where it opens on CRM's pages",
          top.found &&
            !top.covered &&
            (where === 'dashboard' || submenus.dashboard === submenus.native),
          JSON.stringify(top)
        )
      }
      await page.keyboard.press('Escape')
      await sleep(300)
      await page.keyboard.press('Escape')
      await sleep(400)

      await qa.userMenu(page, 'Settings')
      top = await qa.onTop(page, '[role="dialog"]')
      await qa.shot(page, id('settings'))
      record(
        id('settings'),
        'Settings dialog is on top and whole',
        top.found && !top.covered && top.inView,
        JSON.stringify(top)
      )
      await page.keyboard.press('Escape')
      await sleep(700)
      record(
        id('settings-esc'),
        'Esc closes Settings and the page stays',
        !(await page.$('[role="dialog"]')) &&
          (where === 'native' || (await qa.state(page)).shown)
      )

      await qa.userMenu(page, 'About')
      top = await qa.onTop(page, '[role="dialog"]')
      await qa.shot(page, id('about'))
      record(
        id('about'),
        'About dialog is on top',
        top.found && !top.covered,
        JSON.stringify(top)
      )
      await page.mouse.click(1300, 620) // the dimmed part, far from the dialog
      await sleep(700)
      record(
        id('about-outside'),
        'a click beside the dialog closes it',
        !(await page.$('[role="dialog"]'))
      )

      await (await qa.sidebarItem(page, 'Notifications')).click()
      await sleep(800)
      const panelBox = await page.evaluate(() => {
        const el = [
          ...document.querySelectorAll(
            '[data-slot="sidebar"] ~ div, .isolate div.absolute'
          ),
        ].find(
          (node) =>
            node.textContent.trim().startsWith('Notifications') &&
            getComputedStyle(node).position === 'absolute'
        )
        if (!el) return null
        el.dataset.qa = 'notifications'
        return true
      })
      top = panelBox
        ? await qa.onTop(page, '[data-qa="notifications"]')
        : { found: false }
      await qa.shot(page, id('notifications'))
      record(
        id('notifications'),
        'notifications panel is on top of the page',
        top.found && !top.covered,
        JSON.stringify(top)
      )
      await page.mouse.click(1000, 400) // on the page itself
      await sleep(700)
      record(
        id('notifications-outside'),
        'a click on the page closes the notifications panel',
        !(await page.$('[data-qa="notifications"]'))
      )

      await page.mouse.click(1000, 500) // focus is on the page now
      await sleep(200)
      await page.keyboard.down('Control')
      await page.keyboard.press('k')
      await page.keyboard.up('Control')
      await sleep(900)
      const palette = await page.$('.crm-command-palette')
      await qa.shot(page, id('command-palette'))
      record(
        id('command-palette'),
        'Ctrl+K opens the command palette with the focus on the page',
        !!palette
      )
      await page.keyboard.press('Escape')
      await sleep(600)
      record(
        id('command-palette-esc'),
        'Esc closes the palette and the page stays',
        !(await page.$('.crm-command-palette')) &&
          (where === 'native' || (await qa.state(page)).shown)
      )
      await page.close()
    }
  }
}

async function toast(qa) {
  const page = await qa.open(DASHBOARD)
  await qa.dashboardLoaded(page)
  // CRM toasts when saving the profile fails. The save is answered here, in the browser,
  // with an error: nothing reaches the server.
  await page.setRequestInterception(true)
  let blocked = 0
  page.on('request', (request) => {
    const write =
      request.method() !== 'GET' &&
      /frappe\.client\.(set_value|save|insert|delete)|frappe\.desk\.form\.save/.test(
        request.url()
      )
    if (!write) return request.continue()
    blocked++
    request.respond({
      status: 417,
      contentType: 'application/json',
      body: JSON.stringify({
        exc_type: 'ValidationError',
        _server_messages: JSON.stringify([
          JSON.stringify({
            message: 'Shell QA: this save was stopped in the browser',
          }),
        ]),
      }),
    })
  })
  await qa.userMenu(page, 'Settings')
  const edited = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const name = [...dialog.querySelectorAll('span')].find((span) =>
      span.className.includes('font-semibold')
    )
    const pencil = name?.parentElement.querySelector('button')
    pencil?.click()
    return !!pencil
  })
  await sleep(500)
  if (edited) {
    await page.keyboard.type(' QA')
    await page.keyboard.press('Enter')
  }
  await sleep(1500)
  const toast = async () =>
    page.evaluate(() => {
      const el = document.querySelector('[data-sonner-toast]')
      if (!el) return null
      const box = el.getBoundingClientRect()
      const top = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2
      )
      return {
        text: el.textContent.trim().slice(0, 80),
        onTop: el.contains(top),
        box: [box.left, box.top, box.width, box.height].map(Math.round),
      }
    })
  const overDialog = await toast()
  await qa.shot(page, 'toast-over-settings')
  await page.keyboard.press('Escape')
  await sleep(300)
  await page.keyboard.press('Escape')
  await sleep(500)
  const overPage = await toast()
  await qa.shot(page, 'toast-over-dashboard')
  // under an open dialog CRM makes everything else inert, the toast too, so only its presence
  // is checked there (the picture shows it); over the dashboard it must be the top-most thing
  record(
    'toast',
    'a CRM toast shows over the Settings dialog, then on top of the dashboard',
    !!overDialog && !!overPage?.onTop && blocked > 0,
    JSON.stringify({ blocked, overDialog, overPage })
  )
  await page.close()
}

module.exports = { layers, toast }
