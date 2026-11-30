/** The Reports pages, where the app has them. Run through ../shell-qa.cjs. */
const { record, sleep, DEALS } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// The Reports (where the app has them): the same shell, their own header
// ---------------------------------------------------------------------------- //

async function reports(qa) {
  const page = await qa.open(DEALS)
  if (!(await page.$('[data-pranera="label"]'))) {
    console.log('SKIP  reports  this site has no Reports section')
    return page.close()
  }
  await page.evaluate(() =>
    document.querySelector('[data-pranera="label"]').click()
  )
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pranera-panel iframe[data-pranera-page="reports"]')
        ?.contentDocument?.querySelector('main header'),
    { timeout: 30000 }
  )
  await sleep(1000)
  let state = await qa.state(page)
  // CRM's header bar takes no room and draws no line; the page's own header is at the top
  const chrome = await page.evaluate(() => {
    const bar = document.querySelector('#app-header').parentElement
    const style = getComputedStyle(bar)
    return {
      barHeight: Math.round(bar.getBoundingClientRect().height),
      barLine: style.display === 'none' ? '0px' : style.borderBottomWidth,
      panelTop: Math.round(
        document.querySelector('#pranera-panel').getBoundingClientRect().top
      ),
    }
  })
  await qa.shot(page, 'reports-hub')
  record(
    'reports-hub',
    "the Reports label opens the reports page as a CRM route, with its own header in place of CRM's",
    state.route === 'Pranera Reports' &&
      state.url === '/crm/pinned-reports' &&
      state.title === 'Reports' &&
      chrome.barHeight === 0 &&
      chrome.barLine === '0px' &&
      chrome.panelTop === 0,
    JSON.stringify({ ...state, ...chrome })
  )

  const pinned = await page.$('[data-pranera="item"][data-key^="report:"] a')
  if (pinned) {
    const name = await page.evaluate(
      (el) => el.closest('[data-key]').dataset.key.slice(7),
      pinned
    )
    await pinned.click()
    await sleep(2500)
    state = await qa.state(page)
    await qa.shot(page, 'reports-report')
    record(
      'reports-report',
      'a pinned report opens at its own address, as the active item',
      state.url ===
        `/crm/pinned-reports?report=${encodeURIComponent(name).replace(
          /%20/g,
          '+'
        )}` &&
        state.title === name &&
        state.active.join() === name,
      JSON.stringify(state)
    )
    await page.goBack()
    await sleep(1500)
    state = await qa.state(page)
    record(
      'reports-back',
      'Back returns from the report to the reports page',
      state.url === '/crm/pinned-reports' && state.shown,
      state.url
    )
    await page.goBack()
    await sleep(1500)
    state = await qa.state(page)
    record(
      'reports-leave',
      "and Back again leaves to CRM's page",
      state.route === 'Deals' && !state.shown,
      state.url
    )
    await page.goForward()
    await sleep(1500)
  }
  // a dialog of the reports page dims CRM too
  const frame = qa.frame(page, '/deal_wizard/reports')
  await frame.evaluate(() =>
    [...document.querySelectorAll('main button')]
      .find((b) => b.textContent.trim() === 'Add Existing Report')
      .click()
  )
  await sleep(1200)
  const dim = await page.evaluate(
    () => !!document.querySelector('[data-pranera="backdrop"][data-open]')
  )
  await qa.shot(page, 'reports-dialog')
  record(
    'reports-dialog',
    "a dialog of the reports page dims CRM's sidebar",
    dim
  )
  await page.keyboard.press('Escape')
  await sleep(600)
  record(
    'reports-dialog-esc',
    'Esc closes it and the reports page stays',
    (await qa.state(page)).shown &&
      !(await frame.evaluate(() => !!document.querySelector('[role=dialog]')))
  )
  await qa.userMenu(page, 'Settings')
  const top = await qa.onTop(page, '[role="dialog"]')
  await qa.shot(page, 'reports-settings')
  record(
    'reports-settings',
    "CRM's Settings dialog is on top of the reports page",
    top.found && !top.covered,
    JSON.stringify(top)
  )
  record(
    'reports-errors',
    'no script errors',
    page.errors.length === 0,
    page.errors.join(' | ').slice(0, 200)
  )
  await page.close()
}

module.exports = { reports }
