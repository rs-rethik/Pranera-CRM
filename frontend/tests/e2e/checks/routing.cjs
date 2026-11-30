/** CRM's address and history: links, refresh, Back and Forward, the end of a session. Run through ../shell-qa.cjs. */
const { record, sleep, BASE, HOST, DASHBOARD } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// Routing: direct link, refresh, Back and Forward, away and back
// ---------------------------------------------------------------------------- //

async function routing(qa) {
  // a direct link with filters; CRM's "invalid page" must never show on the way in
  let page = await qa.open('/crm/leads/view/list')
  await page.evaluateOnNewDocument(() => {
    window.__sawInvalid = false
    new MutationObserver(() => {
      if (document.body && /Invalid page/.test(document.body.innerText))
        window.__sawInvalid = true
    }).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    })
  })
  await page.goto(`${BASE}${DASHBOARD}?preset=this_year&granularity=year`, {
    waitUntil: 'networkidle2',
  })
  await qa.dashboardLoaded(page)
  let state = await qa.state(page)
  let filters = await qa.frame(page).evaluate(() => location.search)
  record(
    'routing-direct',
    'a direct link opens the dashboard with its filters',
    state.route === 'Pranera Deal Dashboard' &&
      /preset=this_year/.test(filters) &&
      /granularity=year/.test(filters),
    `${state.url} -> frame ${filters}`
  )
  record(
    'routing-direct-clean',
    "CRM's invalid-page screen never shows on the way in",
    !(await page.evaluate(() => window.__sawInvalid))
  )
  await page.close()

  // a link from before the page was a route
  page = await qa.open(
    '/crm/deals/view/list?pranera_panel=dashboard&pranera_q=preset%3Dthis_year'
  )
  await qa.dashboardLoaded(page)
  state = await qa.state(page)
  record(
    'routing-legacy',
    'an old ?pranera_panel link opens the dashboard at its new address',
    state.url === `${DASHBOARD}?preset=this_year`,
    state.url
  )
  await page.close()

  // Back and Forward
  page = await qa.open('/crm/leads/view/list')
  await (await qa.sidebarItem(page, 'Deals')).click()
  await sleep(1500)
  const deals = (await qa.state(page)).url
  await qa.openDashboard(page)
  const frame = qa.frame(page)
  await frame.evaluate(() =>
    [...document.querySelectorAll('main button')]
      .find((b) => b.textContent.trim() === 'Monthly')
      .click()
  )
  await sleep(1500)
  state = await qa.state(page)
  record(
    'routing-filter-url',
    "a filter goes into CRM's address without a new history entry",
    state.url === `${DASHBOARD}?granularity=month`,
    state.url
  )
  await frame.evaluate(() =>
    document.querySelector('main .overflow-y-auto').scrollTo(0, 400)
  )
  let callsBefore = page.calls.length
  await page.goBack()
  await sleep(1500)
  state = await qa.state(page)
  record(
    'routing-back',
    'Back returns to the page before the dashboard',
    state.url === deals && !state.shown,
    `${state.url} (expected ${deals})`
  )
  record(
    'routing-away-quiet',
    'the dashboard asks the server for nothing while the user is elsewhere',
    page.calls.length === callsBefore,
    page.calls.slice(callsBefore).join(',')
  )
  // from here on: was a card ever a loading skeleton, or without its number?
  await frame.evaluate(() => {
    const blank = () =>
      !!document.querySelector('main .animate-pulse') ||
      [...document.querySelectorAll('main button.rounded-lg')].some(
        (card) => !/\d/.test(card.innerText)
      )
    window.__blank = false
    new MutationObserver(() => {
      if (blank()) window.__blank = true
    }).observe(document.querySelector('main'), {
      childList: true,
      subtree: true,
      characterData: true,
    })
  })
  await page.goForward()
  await sleep(2500)
  state = await qa.state(page)
  const kept = await frame.evaluate(() => ({
    search: location.search,
    scroll: document.querySelector('main .overflow-y-auto').scrollTop,
  }))
  record(
    'routing-forward',
    'Forward shows the dashboard again, with its filters and its scroll position',
    state.shown &&
      state.url === `${DASHBOARD}?granularity=month` &&
      /granularity=month/.test(kept.search) &&
      kept.scroll === 400,
    JSON.stringify({ ...kept, url: state.url })
  )
  let again = page.calls.slice(callsBefore)
  record(
    'routing-reread',
    'coming back reads each of the three sections once more, with the numbers still on screen',
    again.length === 3 &&
      again.every((call) => call === 'get_section') &&
      !(await frame.evaluate(() => window.__blank)),
    again.join(',')
  )

  // away through the sidebar and back through it
  await (await qa.sidebarItem(page, 'Leads')).click()
  await sleep(1500)
  record(
    'routing-away',
    'a CRM sidebar item leaves the dashboard',
    !(await qa.state(page)).shown && (await qa.state(page)).route === 'Leads'
  )
  callsBefore = page.calls.length
  const item = await page.evaluate(() => {
    const link = document.querySelector(
      '[data-pranera="item"][data-key="dashboard"] a'
    )
    return link.getAttribute('href')
  })
  await qa.openDashboard(page)
  await sleep(1000)
  state = await qa.state(page)
  const left = await frame.evaluate(() => ({
    search: location.search,
    scroll: document.querySelector('main .overflow-y-auto').scrollTop,
  }))
  again = page.calls.slice(callsBefore)
  record(
    'routing-return',
    'the dashboard item returns to it as the user left it: filters, scroll position, one more read',
    state.shown &&
      state.url === `${DASHBOARD}?granularity=month` &&
      left.scroll === 400 &&
      again.length === 3 &&
      item === DASHBOARD,
    JSON.stringify({ ...left, url: state.url, link: item, calls: again })
  )
  await qa.openDashboard(page) // pressed again while it shows: nothing happens
  await sleep(800)
  record(
    'routing-item-again',
    'pressing the item on the dashboard itself changes nothing and reads nothing',
    (await qa.state(page)).url === `${DASHBOARD}?granularity=month` &&
      page.calls.length === callsBefore + 3,
    page.calls.slice(callsBefore + 3).join(',')
  )

  // refresh with filters
  await page.goto(`${BASE}${DASHBOARD}?preset=this_year`, {
    waitUntil: 'networkidle2',
  })
  await qa.dashboardLoaded(page)
  await page.reload({ waitUntil: 'networkidle2' })
  await qa.dashboardLoaded(page)
  filters = await qa.frame(page).evaluate(() => location.search)
  record(
    'routing-refresh',
    'a refresh keeps the filters',
    /preset=this_year/.test(filters) &&
      (await qa.state(page)).url === `${DASHBOARD}?preset=this_year`,
    filters
  )

  // a deal in a list opens in CRM, and Back returns to the dashboard
  await qa
    .frame(page)
    .evaluate(() =>
      [...document.querySelectorAll('main button.rounded-lg')]
        .find((b) => b.innerText.startsWith('Pipeline'))
        .click()
    )
  await sleep(1500)
  await qa
    .frame(page)
    .evaluate(() => document.querySelector('[role=dialog] tbody tr').click())
  await sleep(2000)
  state = await qa.state(page)
  const dimmed = () =>
    page.evaluate(
      () => !!document.querySelector('[data-pranera="backdrop"][data-open]')
    )
  await qa.shot(page, 'routing-deal-from-list')
  record(
    'routing-open-deal',
    'a deal in a list opens in CRM, and CRM is not left dimmed',
    state.route === 'Deal' && !state.shown && !(await dimmed()),
    state.url
  )
  await page.goBack()
  await sleep(1500)
  state = await qa.state(page)
  const listOpen = await qa
    .frame(page)
    .evaluate(() => !!document.querySelector('[role=dialog] tbody tr'))
  await qa.shot(page, 'routing-back-to-list')
  record(
    'routing-open-deal-back',
    'Back from the deal returns to the dashboard with the list still open, and CRM dimmed again',
    state.shown &&
      state.url.startsWith(DASHBOARD) &&
      listOpen &&
      (await dimmed()),
    JSON.stringify({ url: state.url, listOpen, dimmed: await dimmed() })
  )
  record(
    'routing-errors',
    'no script errors',
    page.errors.length === 0,
    page.errors.join(' | ').slice(0, 200)
  )
  await page.close()
}

async function session(qa) {
  const page = await qa.open(DASHBOARD)
  await qa.dashboardLoaded(page)
  // the session ends (here: its cookie is dropped in this browser only); the next read of the
  // page must send all of CRM to the sign-in page, not show a sign-in form inside the page
  await page.deleteCookie({ name: 'sid', domain: HOST })
  await Promise.all([
    page.waitForNavigation({ timeout: 20000 }).catch(() => null),
    qa
      .frame(page)
      .evaluate(() =>
        [...document.querySelectorAll('main button')]
          .find((b) => b.getAttribute('aria-label') === 'Refresh')
          .click()
      ),
  ])
  await sleep(1500)
  const url = page.url().replace(BASE, '')
  await qa.shot(page, 'session-ended')
  record(
    'session-end',
    'an ended session sends the whole of CRM to sign in, and back to the dashboard after',
    url.startsWith('/login') && decodeURIComponent(url).includes(DASHBOARD),
    url
  )
  await page.close()
}

module.exports = { routing, session }
