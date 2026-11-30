/** The page's own menus, date picker and lists, inside CRM. Run through ../shell-qa.cjs. */
const { record, sleep, DASHBOARD } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// The dashboard's own menus and dialog, inside CRM
// ---------------------------------------------------------------------------- //

/** A point of CRM's sidebar with nothing to press under it. */
function quietSidebarPoint(page) {
  return page.evaluate(() => {
    const bar = document
      .querySelector('[data-slot="sidebar"]')
      .getBoundingClientRect()
    for (let y = bar.bottom - 20; y > bar.top + 60; y -= 8) {
      for (const x of [bar.left + 6, bar.left + bar.width / 2, bar.right - 6]) {
        const el = document.elementFromPoint(x, y)
        if (el && !el.closest('a,button,[role=button],input,[data-pranera]'))
          return { x, y }
      }
    }
    return { x: bar.left + 2, y: bar.bottom - 2 }
  })
}

async function pageLayers(qa) {
  for (const theme of ['light', 'dark']) {
    const tag = theme === 'dark' ? '-dark' : ''
    const page = await qa.open(`${DASHBOARD}?preset=this_year`, { theme })
    await qa.dashboardLoaded(page)
    const frame = qa.frame(page)
    const quiet = await quietSidebarPoint(page)
    // a real press: frappe-ui's Select opens on pointerdown, which a scripted click() does not send
    const pressButton = async (label) => {
      const button = await frame.evaluateHandle(
        (text) =>
          [...document.querySelectorAll('main button')].find((b) =>
            b.textContent.trim().startsWith(text)
          ),
        label
      )
      await button.asElement().click()
    }
    const popupInFrame = () =>
      frame.evaluate(() => {
        const el = document.querySelector(
          '[role=listbox], [role=menu], [role=dialog], [data-reka-popper-content-wrapper]'
        )
        if (!el) return null
        const box = el.getBoundingClientRect()
        return {
          inView:
            box.left >= 0 &&
            box.top >= 0 &&
            box.right <= innerWidth + 1 &&
            box.bottom <= innerHeight + 1,
          box: [box.left, box.top, box.width, box.height].map(Math.round),
        }
      })

    for (const [name, label] of [
      ['period', 'This year'],
      ['sales-person', 'All Sales Persons'],
      ['territory', 'All territories'],
    ]) {
      await pressButton(label)
      await sleep(500)
      const popup = await popupInFrame()
      await qa.shot(page, `page-${name}-menu${tag}`)
      record(
        `page-${name}-menu${tag}`,
        `${label} menu opens whole inside the page`,
        !!popup?.inView,
        JSON.stringify(popup)
      )
      await page.mouse.click(quiet.x, quiet.y) // a press on CRM, outside the page
      await sleep(500)
      record(
        `page-${name}-outside${tag}`,
        `a press on CRM's sidebar closes the ${label} menu`,
        !(await popupInFrame())
      )
      await pressButton(label)
      await sleep(400)
      await page.keyboard.press('Escape')
      await sleep(400)
      const state = await qa.state(page)
      record(
        `page-${name}-esc${tag}`,
        'Esc closes the menu and the dashboard stays',
        !(await popupInFrame()) && state.shown,
        state.url
      )
    }

    // the list behind a card: a dialog of the page, dimming all of CRM
    await frame.evaluate(() =>
      document.querySelector('main button.rounded-lg').click()
    )
    await sleep(1200)
    const dim = await page.evaluate((point) => {
      const backdrop = document.querySelector('[data-pranera="backdrop"]')
      const frameEl = document.querySelector(
        '#pranera-panel iframe:not([hidden])'
      )
      const overlay = frameEl.contentDocument.querySelector('.dialog-overlay')
      const over = (x, y) => document.elementFromPoint(x, y) === backdrop
      const header = document
        .querySelector('#app-header')
        .getBoundingClientRect()
      return {
        open: !!backdrop && backdrop.hasAttribute('data-open'),
        sameColor:
          !!backdrop &&
          !!overlay &&
          getComputedStyle(backdrop).backgroundColor ===
            frameEl.contentWindow.getComputedStyle(overlay).backgroundColor,
        zIndex: backdrop && getComputedStyle(backdrop).zIndex,
        coversSidebar: over(point.x, point.y),
        coversHeader: over(
          header.left + header.width / 2,
          header.top + header.height / 2
        ),
        leavesPage: !over(
          frameEl.getBoundingClientRect().left + 40,
          frameEl.getBoundingClientRect().top + 40
        ),
      }
    }, quiet)
    await qa.shot(page, `page-dialog${tag}`)
    record(
      `page-dialog-dim${tag}`,
      "a dialog of the page dims CRM's sidebar and header in the same colour, without a z-index",
      dim.open &&
        dim.sameColor &&
        dim.zIndex === 'auto' &&
        dim.coversSidebar &&
        dim.coversHeader &&
        dim.leavesPage,
      JSON.stringify(dim)
    )
    await page.mouse.click(quiet.x, quiet.y)
    await sleep(800)
    let closed = await frame.evaluate(
      () => !document.querySelector('[role=dialog]')
    )
    let undimmed = await page.evaluate(
      () => !document.querySelector('[data-pranera="backdrop"][data-open]')
    )
    record(
      `page-dialog-outside${tag}`,
      'a press on the dimmed sidebar closes the dialog and the dimming, and does not use the sidebar',
      closed && undimmed && (await qa.state(page)).shown
    )

    await frame.evaluate(() =>
      document.querySelector('main button.rounded-lg').click()
    )
    await sleep(1000)
    await page.keyboard.press('Escape')
    await sleep(800)
    closed = await frame.evaluate(
      () => !document.querySelector('[role=dialog]')
    )
    const state = await qa.state(page)
    record(
      `page-dialog-esc${tag}`,
      'Esc closes the dialog and the dashboard stays',
      closed && state.shown && state.route === 'Pranera Deal Dashboard',
      JSON.stringify(state)
    )
    record(
      `page-errors${tag}`,
      'no script errors',
      page.errors.length === 0,
      page.errors.join(' | ').slice(0, 200)
    )
    await page.close()
  }
}

async function datePicker(qa) {
  for (const theme of ['light', 'dark']) {
    const tag = theme === 'dark' ? '-dark' : ''
    const page = await qa.open(
      `${DASHBOARD}?preset=custom&from=2026-11-01&to=2026-11-30`,
      { theme }
    )
    await qa.dashboardLoaded(page)
    const frame = qa.frame(page)
    const quiet = await quietSidebarPoint(page)
    const calendar = () =>
      frame.evaluate(() => {
        const el = document.querySelector(
          '[data-reka-popper-content-wrapper], [role=dialog]'
        )
        if (!el) return null
        const box = el.getBoundingClientRect()
        return {
          inView:
            box.left >= 0 &&
            box.top >= 0 &&
            box.right <= innerWidth + 1 &&
            box.bottom <= innerHeight + 1,
          box: [box.left, box.top, box.width, box.height].map(Math.round),
        }
      })
    const press = async () => (await frame.$('main input')).click()
    await press()
    await sleep(600)
    const open = await calendar()
    await qa.shot(page, `page-date-picker${tag}`)
    record(
      `page-date-picker${tag}`,
      'the date range picker opens whole inside the page',
      !!open?.inView,
      JSON.stringify(open)
    )
    await page.mouse.click(quiet.x, quiet.y)
    await sleep(600)
    record(
      `page-date-picker-outside${tag}`,
      "a press on CRM's sidebar closes the date picker",
      !(await calendar())
    )
    await press()
    await sleep(500)
    await page.keyboard.press('Escape')
    await sleep(500)
    const state = await qa.state(page)
    record(
      `page-date-picker-esc${tag}`,
      'Esc closes the date picker and the dashboard stays',
      !(await calendar()) && state.shown,
      state.url
    )
    await page.close()
  }
}

module.exports = { pageLayers, datePicker }
