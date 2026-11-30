/** How the page sits in CRM's layout: no stacking context, and CRM's floating card. Run through ../shell-qa.cjs. */
const { record, sleep, DASHBOARD, DEALS } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// The reason the layers work: the page is in the flow of CRM's layout
// ---------------------------------------------------------------------------- //

async function stacking(qa) {
  // every element from `start` up to CRM's layout root that starts a stacking context
  const walk = (page, startSelector) =>
    page.evaluate((selector) => {
      const reasons = (el) => {
        const style = getComputedStyle(el)
        const parent = el.parentElement
          ? getComputedStyle(el.parentElement).display
          : ''
        const found = []
        if (
          (style.position !== 'static' || /flex|grid/.test(parent)) &&
          style.zIndex !== 'auto'
        )
          found.push(`z-index ${style.zIndex}`)
        if (['fixed', 'sticky'].includes(style.position))
          found.push(`position ${style.position}`)
        if (Number(style.opacity) < 1) found.push('opacity')
        for (const property of [
          'transform',
          'filter',
          'perspective',
          'clipPath',
          'maskImage',
          'backdropFilter',
        ]) {
          if (style[property] && style[property] !== 'none')
            found.push(property)
        }
        if (style.isolation === 'isolate') found.push('isolation')
        if (style.mixBlendMode !== 'normal') found.push('mix-blend-mode')
        if (
          /transform|opacity|filter|perspective|clip-path|mask|isolation|z-index/.test(
            style.willChange
          )
        )
          found.push(`will-change ${style.willChange}`)
        if (/layout|paint|strict|content/.test(style.contain))
          found.push(`contain ${style.contain}`)
        if (style.containerType && style.containerType !== 'normal')
          found.push(`container-type ${style.containerType}`)
        return found
      }
      const start = document.querySelector(selector)
      const root = start?.closest('.isolate')
      if (!start || !root) return { found: false }
      const chain = []
      for (let el = start; el && el !== root; el = el.parentElement) {
        const style = getComputedStyle(el)
        chain.push({
          el: el.tagName.toLowerCase() + (el.id ? `#${el.id}` : ''),
          position: style.position,
          zIndex: style.zIndex,
          reasons: reasons(el),
        })
      }
      return {
        found: true,
        chain,
        rootIsolated: getComputedStyle(root).isolation === 'isolate',
        inRoot: root.contains(start),
      }
    }, startSelector)
  const clean = (result) =>
    result.found &&
    result.inRoot &&
    result.rootIsolated &&
    result.chain.every((step) => step.reasons.length === 0)

  for (const [name, width] of [
    ['desktop', 1366],
    ['mobile', 390],
  ]) {
    const size = width < 640 ? { width, height: 844 } : {}
    const ours = await qa.open(DASHBOARD, size)
    await qa.dashboardLoaded(ours)
    const page = await walk(ours, '#pranera-panel iframe:not([hidden])')
    record(
      `stacking-${name}`,
      "the page, its host and CRM's column start no stacking context, inside CRM's isolated layout",
      clean(page) &&
        page.chain
          .slice(0, 2)
          .every(
            (step) => step.position === 'static' && step.zIndex === 'auto'
          ),
      JSON.stringify(page)
    )
    await ours.close()

    const native = await qa.open(DEALS, size)
    await native.evaluate(() => {
      // the root of CRM's own page: what follows the header bar in the column
      const bar = document.querySelector('#app-header').parentElement
      ;(bar.nextElementSibling || bar).dataset.qa = 'native-page'
    })
    const deals = await walk(native, '[data-qa="native-page"]')
    record(
      `stacking-${name}-native`,
      "CRM's own Deals page is built the same way",
      clean(deals),
      JSON.stringify(deals)
    )
    await native.close()
  }
}

// A card CRM floats over every page (its "Getting started" steps, its help) is over our page too.
// A list of the page cannot be drawn above it: the card is dimmed with the rest of CRM
// and the list keeps clear of it.
async function floaters(qa) {
  for (const [name, width] of [
    ['', 1366],
    ['-1024', 1024],
    ['-768', 768],
  ]) {
    const page = await qa.open(`${DASHBOARD}?preset=this_year`, {
      width,
      keepOnboarding: true,
    })
    await qa.dashboardLoaded(page)
    const card = () =>
      page.evaluate(() => {
        const el = [...document.querySelectorAll('.isolate > div.fixed')].find(
          (node) => /Getting started|Help center/.test(node.textContent)
        )
        if (!el) return null
        const box = el.getBoundingClientRect()
        const top = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2
        )
        const frame = document.querySelector(
          '#pranera-panel iframe:not([hidden])'
        )
        const content = frame.contentDocument.querySelector('.dialog-content')
        let dialog = null
        if (content) {
          const own = content.getBoundingClientRect()
          const offset = frame.getBoundingClientRect()
          const left = offset.left + own.left
          const right = offset.left + own.right
          dialog = {
            left: Math.round(left),
            right: Math.round(right),
            clear: right <= box.left || left >= box.right,
            whole: own.left >= 0 && own.right <= frame.clientWidth + 1,
          }
        }
        return {
          onTop: el.contains(top),
          dimmed: top === document.querySelector('[data-pranera="backdrop"]'),
          cardLeft: Math.round(box.left),
          dialog,
        }
      })
    const before = await card()
    if (!before) {
      console.log('SKIP  floaters  this user has no floating card to test with')
      return page.close()
    }
    await qa.shot(page, `floater-over-dashboard${name}`)
    record(
      `floater-over-page${name}`,
      "CRM's floating card is above the dashboard, as above a CRM page",
      before.onTop,
      JSON.stringify(before)
    )
    await qa
      .frame(page)
      .evaluate(() => document.querySelector('main button.rounded-lg').click())
    await sleep(1200)
    const during = await card()
    await qa.shot(page, `floater-beside-page-dialog${name}`)
    record(
      `floater-dimmed${name}`,
      'a list of the page dims the floating card with the rest of CRM',
      during.dimmed,
      JSON.stringify(during)
    )
    // with too little room beside the card (a narrow window) the list stays in the middle
    const room = width >= 1024
    record(
      `floater-clear${name}`,
      room
        ? 'the list keeps clear of the card and is whole'
        : 'with no room beside the card, the list stays in the middle of the page',
      !!during.dialog && during.dialog.whole && during.dialog.clear === room,
      JSON.stringify(during.dialog)
    )
    await page.keyboard.press('Escape')
    await sleep(800)
    const after = await card()
    record(
      `floater-back${name}`,
      'closing the list gives the card back',
      after.onTop && !after.dimmed,
      JSON.stringify(after)
    )
    await page.close()
  }
}

module.exports = { stacking, floaters }
