/** CRM's header bar, scrolling, and the layout at several widths and zooms. Run through ../shell-qa.cjs. */
const path = require('path')
const { record, OUT, DASHBOARD, DEALS } = require('../lib/qa.cjs')

// ---------------------------------------------------------------------------- //
// Header bar and scrolling, against CRM's own Dashboard page
// ---------------------------------------------------------------------------- //

async function header(qa) {
  const measure = (page) =>
    page.evaluate(() => {
      const bar = document.querySelector('#app-header').parentElement
      const header = document.querySelector('#app-header header')
      const title = header.querySelector('a')
      const column = bar.parentElement
      const box = (el) =>
        (({ left, top, width, height }) =>
          [left, top, width, height].map(Math.round))(
          el.getBoundingClientRect()
        )
      const style = getComputedStyle(title)
      return {
        bar: box(bar),
        barBorder: getComputedStyle(bar).borderBottomWidth,
        header: box(header).slice(1),
        titleLeft: box(title)[0],
        titleTop: box(title)[1],
        font: `${style.fontSize}/${style.fontWeight}/${style.lineHeight}`,
        color: style.color,
        ariaCurrent: title.getAttribute('aria-current'),
        columnScrolls: column.scrollHeight > column.clientHeight,
        pageScrolls: document.documentElement.scrollHeight > innerHeight,
      }
    })
  for (const theme of ['light', 'dark']) {
    const tag = theme === 'dark' ? '-dark' : ''
    const native = await qa.open('/crm/dashboard', { theme })
    const ours = await qa.open(DASHBOARD, { theme })
    await qa.dashboardLoaded(ours)
    const [a, b] = [await measure(native), await measure(ours)]
    await native.screenshot({
      path: path.join(OUT, `header-native${tag}.png`),
      clip: { x: 0, y: 0, width: 1366, height: 120 },
    })
    await ours.screenshot({
      path: path.join(OUT, `header-ours${tag}.png`),
      clip: { x: 0, y: 0, width: 1366, height: 120 },
    })
    const same = [
      'bar',
      'barBorder',
      'header',
      'titleLeft',
      'titleTop',
      'font',
      'color',
      'ariaCurrent',
    ].filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
    record(
      `header-parity${tag}`,
      "the header bar and its title match CRM's Dashboard page",
      same.length === 0,
      same.length
        ? JSON.stringify({ differs: same, native: a, ours: b })
        : JSON.stringify(b)
    )
    const inner = await qa.frame(ours).evaluate(() => {
      const scroller = document.querySelector('main .overflow-y-auto')
      return {
        documentScrolls:
          document.documentElement.scrollHeight > innerHeight + 1,
        innerScrolls: scroller.scrollHeight > scroller.clientHeight,
      }
    })
    record(
      `scroll${tag}`,
      "one scrollbar: the page's content scrolls, CRM's column and the window do not",
      !b.columnScrolls &&
        !b.pageScrolls &&
        !inner.documentScrolls &&
        inner.innerScrolls,
      JSON.stringify({
        ...inner,
        column: b.columnScrolls,
        window: b.pageScrolls,
        nativeColumn: a.columnScrolls,
      })
    )
    await native.close()
    await ours.close()
  }
}

// ---------------------------------------------------------------------------- //
// Widths and zoom: nothing overflows, at any size CRM itself supports
// ---------------------------------------------------------------------------- //

async function responsive(qa) {
  // browser zoom changes the CSS width of the window: 1366 px at 80% is 1708 px wide to the page
  const sizes = [
    ['1366', 1366, 651, 1],
    ['1024', 1024, 700, 1],
    ['768', 768, 900, 1],
    // CRM is in its mobile layout below 768 px; the page's own narrow layout starts at 640
    ['700', 700, 900, 1],
    ['390', 390, 844, 1],
    ['zoom-80', 1708, 814, 0.8],
    ['zoom-125', 1093, 521, 1.25],
  ]
  for (const [name, width, height, scale] of sizes) {
    const page = await qa.open(`${DASHBOARD}?preset=this_year`, {
      width,
      height,
      scale,
    })
    await qa.dashboardLoaded(page)
    const shell = await page.evaluate(() => {
      const panel = document.querySelector('#pranera-panel')
      const column = panel.parentElement
      return {
        window: document.documentElement.scrollWidth - innerWidth,
        column: column.scrollWidth - column.clientWidth,
        columnTall: column.scrollHeight - column.clientHeight,
        panelRight:
          Math.round(panel.getBoundingClientRect().right) - innerWidth,
        panelBottom:
          Math.round(panel.getBoundingClientRect().bottom) - innerHeight,
      }
    })
    const inside = await qa.frame(page).evaluate(() => {
      const scroller = document.querySelector('main .overflow-y-auto')
      const wide = [
        ...document.querySelectorAll(
          'main section, main button.rounded-lg, main table'
        ),
      ].filter(
        (el) =>
          el.getBoundingClientRect().right > innerWidth + 1 &&
          !el.closest('.overflow-auto, .overflow-x-auto')
      ).length
      return {
        sideways: scroller.scrollWidth - scroller.clientWidth,
        document: document.documentElement.scrollWidth - innerWidth,
        wide,
      }
    })
    await qa.shot(page, `responsive-${name}`)
    const fits =
      Object.values(shell).every((extra) => extra <= 0) &&
      inside.sideways <= 0 &&
      inside.document <= 0 &&
      inside.wide === 0
    record(
      `responsive-${name}`,
      `fits at ${width} px wide (${Math.round(scale * 100)}% zoom)`,
      fits,
      JSON.stringify({ shell, inside })
    )
    await page.close()
    const native = await qa.open(DEALS, { width, height, scale })
    await qa.shot(native, `responsive-${name}-native`)
    await native.close()
  }
}

module.exports = { header, responsive }
