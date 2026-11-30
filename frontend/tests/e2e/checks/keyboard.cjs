/** The focus order and the focus rings. Run through ../shell-qa.cjs. */
const { record, sleep, DASHBOARD } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// Keyboard: the focus order and the focus rings
// ---------------------------------------------------------------------------- //

async function focus(qa) {
  const page = await qa.open(`${DASHBOARD}?preset=this_year`)
  await qa.dashboardLoaded(page)
  const focused = () =>
    page.evaluate(() => {
      let doc = document
      let el = doc.activeElement
      let inPage = false
      while (el?.tagName === 'IFRAME') {
        inPage = true
        doc = el.contentDocument
        el = doc.activeElement
      }
      if (!el || el === doc.body)
        return { where: inPage ? 'page' : 'crm', what: 'body' }
      const style = doc.defaultView.getComputedStyle(el)
      const ring =
        style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
          ? 'outline'
          : style.boxShadow !== 'none'
          ? 'shadow'
          : ''
      return {
        where: inPage ? 'page' : 'crm',
        what: (
          el.getAttribute('aria-label') ||
          el.textContent.trim() ||
          el.tagName
        ).slice(0, 30),
        tag: el.tagName,
        ring,
        ours: !!el.closest('[data-pranera]'),
      }
    })
  // from CRM's last sidebar item before ours, through ours, into the page
  await (await page.$('a[href^="/crm/call-logs"]')).focus()
  const stops = []
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab')
    await sleep(120)
    stops.push(await focused())
  }
  const order = stops.map((stop) => `${stop.where}:${stop.what}`)
  const firstPage = stops.findIndex((stop) => stop.where === 'page')
  const ourItem = stops.findIndex(
    (stop) => stop.what === 'Deal Dashboard' && stop.ours
  )
  record(
    'focus-order',
    "Tab goes from CRM's items to ours, then on into the page",
    ourItem === 0 &&
      firstPage > ourItem &&
      stops.slice(firstPage).every((stop) => stop.where === 'page'),
    order.join(' > ')
  )
  const noRing = stops
    .filter((stop) => stop.what !== 'body' && !stop.ring)
    .map((stop) => `${stop.where}:${stop.what}`)
  record(
    'focus-rings',
    'every stop shows a focus ring',
    noRing.length === 0,
    noRing.length ? `no ring on ${noRing.join(', ')}` : `${stops.length} stops`
  )

  // our sidebar item against CRM's own, focused by keyboard
  const ring = async (selector) => {
    await (await page.$('[data-slot="sidebar"] button')).focus()
    await page.evaluate(
      (sel) => document.querySelector(sel).previousElementSibling,
      selector
    )
    await (await page.$(selector)).focus()
    await page.keyboard.down('Shift')
    await page.keyboard.press('Tab')
    await page.keyboard.up('Shift')
    await page.keyboard.press('Tab')
    await sleep(150)
    return page.evaluate(() => {
      const style = getComputedStyle(document.activeElement)
      return {
        outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        shadow: style.boxShadow,
      }
    })
  }
  const native = await ring('a[href^="/crm/call-logs"]')
  await qa.shot(page, 'focus-native-item')
  const ours = await ring('[data-pranera="item"][data-key="dashboard"] a')
  await qa.shot(page, 'focus-our-item')
  record(
    'focus-item-parity',
    "our sidebar item takes the same focus ring as CRM's",
    JSON.stringify(native) === JSON.stringify(ours),
    JSON.stringify({ native, ours })
  )

  // into the page: a filter and a card with their rings
  await page.mouse.click(700, 60)
  const frame = qa.frame(page)
  await frame.evaluate(() => document.querySelector('main button').focus())
  await page.keyboard.press('Tab')
  await sleep(150)
  await qa.shot(page, 'focus-filter')
  // the first card is the next stop after the last control above it
  await frame.evaluate(() => {
    const buttons = [...document.querySelectorAll('main button')]
    buttons[
      buttons.findIndex((button) => button.matches('.rounded-lg')) - 1
    ].focus()
  })
  await page.keyboard.press('Tab')
  await sleep(150)
  await qa.shot(page, 'focus-card')
  const card = await focused()
  record(
    'focus-card-ring',
    'a card focused by keyboard shows its ring',
    card.where === 'page' && !!card.ring,
    JSON.stringify(card)
  )
  await page.keyboard.press('Enter')
  await sleep(1200)
  const dialog = await frame.evaluate(() => {
    const open = document.querySelector('[role=dialog]')
    return {
      open: !!open,
      focusInside: !!open && open.contains(document.activeElement),
    }
  })
  record(
    'focus-dialog',
    'Enter on a card opens its list and the focus moves into it',
    dialog.open && dialog.focusInside,
    JSON.stringify(dialog)
  )
  await page.close()
}

module.exports = { focus }
