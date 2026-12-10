/**
 * 插件页上的设置卡片。只有一个语言下拉框：选项就是语言包目录里的文件，
 * 每次打开都重新扫一遍，所以新丢进去的文件不用重启就能看见。
 * 整段外面套了 try/catch —— 卡片起不来不能让聊天界面跟着坏。
 */
/**
 * 插件页上的语言面板：把语言包目录里的文件列成一个下拉框，并把选中的
 * 语言写进宿主的配置文件。现在只负责「显示和保存」，还不跟摘要逻辑相连。
 */
export function installSettingsCard(ctx, tr, { React, h, applyUiText, useUiRevision }) {
  // 重置后落到的值，跟宿主的 DEFAULT_CONFIG 保持一致。
  var DEFAULT_LABEL = 'en'

  function rpc(endpoint, payload) {
    return new Promise(function (resolve) {
      var connection = ctx.get('connection')
      if (connection === undefined || connection.rpc === undefined) {
        resolve({ ok: false, error: { message: tr('error.connection') } })
        return
      }
      connection.rpc
        .call('/compact-region', endpoint, payload, undefined)
        .then(function (result) { resolve(result !== null && typeof result === 'object' ? result : { ok: false }) })
        .catch(function (error) { resolve({ ok: false, error: { message: String((error && error.message) || error) } }) })
    })
  }

  function shape(result) {
    if (result.ok === true && result.value !== null && typeof result.value === 'object') return result.value
    var raw = (result.error && result.error.message) || tr('error.read')
    // 旧版宿主对每个请求都先要 sessionId；撞上它说明宿主这一半没重启。
    var friendly = /sessionid/i.test(raw)
      ? tr('error.staleHost')
      : tr('error.host', { message: raw })
    return { dir: '', packs: [], config: null, error: friendly, detail: raw }
  }

  function loadState() {
    // 一次拿全：目录里的语言包 + 当前配置 + 这个语言对应的界面文案。
    return rpc('state', {}).then(function (result) {
      var next = shape(result)
      if (next.ui !== null && typeof next.ui === 'object') applyUiText(next.ui)
      return next
    })
  }

  function saveLanguage(id) {
    return rpc('config/set', { language: id }).then(function (result) {
      if (result.ok !== true || result.value === null || typeof result.value !== 'object') return null
      return result.value
    })
  }

  function resetLanguage() {
    return rpc('config/reset', {}).then(function (result) {
      if (result.ok !== true || result.value === null || typeof result.value !== 'object') return null
      return result.value
    })
  }

  var rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }
  var labelStyle = { fontSize: '13px', lineHeight: '20px', color: 'inherit' }
  var buttonStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    minWidth: '128px',
    justifyContent: 'space-between',
    fontSize: '13px',
    lineHeight: '20px',
    padding: '5px 10px',
    borderRadius: '8px',
    cursor: 'pointer',
    color: 'inherit',
    background: 'rgba(255,255,255,.06)',
    border: '1px solid rgba(255,255,255,.10)',
  }
  var menuStyle = {
    position: 'absolute',
    top: 'calc(100% + 6px)',
    right: '0',
    zIndex: 20,
    minWidth: '180px',
    maxHeight: '260px',
    overflowY: 'auto',
    padding: '4px',
    borderRadius: '10px',
    background: '#2b2b2b',
    border: '1px solid rgba(255,255,255,.10)',
    boxShadow: '0 12px 32px rgba(0,0,0,.45)',
  }
  var itemStyle = function (active, dim, busy) {
    return {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '12px',
      width: '100%',
      padding: '7px 10px',
      borderRadius: '7px',
      border: '0',
      cursor: dim || busy ? 'default' : 'pointer',
      textAlign: 'left',
      fontSize: '13px',
      lineHeight: '18px',
      color: dim ? 'rgba(255,255,255,.32)' : active ? '#fff' : 'rgba(255,255,255,.86)',
      background: dim ? 'transparent' : active ? 'rgba(255,255,255,.10)' : 'transparent',
    }
  }
  var resetStyle = {
    flex: '0 0 auto',
    fontSize: '12px',
    lineHeight: '20px',
    padding: '5px 10px',
    borderRadius: '8px',
    cursor: 'pointer',
    color: 'var(--dsw-alias-label-secondary, #b9b9b9)',
    background: 'transparent',
    border: '1px solid rgba(255,255,255,.10)',
  }
  var hintStyle = {
    margin: '0',
    fontSize: '12px',
    lineHeight: '18px',
    color: 'var(--dsw-alias-label-tertiary, #9a9a9a)',
    wordBreak: 'break-all',
  }
  var dirStyle = {
    padding: '2px 10px 6px',
    fontSize: '11px',
    lineHeight: '16px',
    color: 'rgba(255,255,255,.45)',
    wordBreak: 'break-all',
  }

  function SettingsCard() {
    useUiRevision()
    var dataState = React.useState(null)
    var data = dataState[0]
    var setData = dataState[1]
    var openState = React.useState(false)
    var open = openState[0]
    var setOpen = openState[1]
    var busyState = React.useState(false)
    var busy = busyState[0]
    var setBusy = busyState[1]
    var tickState = React.useState(0)
    var tick = tickState[0]
    var reload = tickState[1]

    React.useEffect(function () {
      var alive = true
      function pull() {
        loadState().then(function (next) { if (alive) setData(next) })
      }
      pull()
      // 只在菜单展开时每秒重扫；收起就停，不在后台空转。
      if (!open) {
        return function () { alive = false }
      }
      var timer = window.setInterval(pull, 1000)
      return function () {
        alive = false
        window.clearInterval(timer)
      }
    }, [open, tick])

    function apply(write) {
      if (busy) return
      setBusy(true)
      write().then(function (saved) {
        setBusy(false)
        if (saved !== null) setData(saved)
        setOpen(false)
      })
    }

    function choose(id) {
      apply(function () { return saveLanguage(id) })
    }

    function restore() {
      apply(resetLanguage)
    }

    var packs = data !== null && Array.isArray(data.packs) ? data.packs : []
    var config = data !== null && data.config !== null && typeof data.config === 'object' ? data.config : null
    var value = config !== null && config.value !== null && typeof config.value === 'object' ? config.value : null
    var current = value !== null && typeof value.language === 'string' && value.language.length > 0
      ? value.language
      : DEFAULT_LABEL
    var currentBroken = false
    var currentLabel = current
    for (var i = 0; i < packs.length; i += 1) {
      if (packs[i].id !== current) continue
      if (packs[i].problem !== undefined) currentBroken = true
      if (typeof packs[i].name === 'string' && packs[i].name.length > 0) currentLabel = packs[i].name
    }

    var body
    if (data === null) {
      body = [h('div', { key: 'wait', style: itemStyle(false) }, tr('card.loading'))]
    } else if (packs.length === 0) {
      body = [
        h('div', { key: 'empty', style: itemStyle(false) }, tr('card.empty')),
        data.dir.length > 0 ? h('div', { key: 'dir', style: dirStyle }, data.dir) : null,
      ]
    } else {
      body = packs.map(function (pack) {
        var broken = pack.problem !== undefined
        return h('button', {
          key: pack.id,
          type: 'button',
          disabled: broken || busy,
          title: broken ? tr('card.unparsable', { reason: String(pack.problem) }) : undefined,
          onClick: broken ? undefined : function () { choose(pack.id) },
          style: itemStyle(pack.id === current, broken, busy),
        }, [
          h('span', { key: 'name' }, typeof pack.name === 'string' && pack.name.length > 0 ? pack.name : pack.id),
          broken
            ? h('span', { key: 'bad', style: { fontSize: '11px', letterSpacing: '.02em' } }, tr('card.unavailable'))
            : pack.id === current
              ? h('span', { key: 'tick', style: { opacity: 0.85 } }, '✓')
              : null,
        ])
      })
    }

    var hints = []
    if (data !== null && typeof data.error === 'string') {
      hints.push(h('p', { key: 'err', style: hintStyle, title: data.detail }, data.error))
    }
    if (config !== null && typeof config.problem === 'string') {
      hints.push(h('p', { key: 'cfg', style: hintStyle }, tr('card.configBroken', { reason: config.problem })))
    }
    if (data !== null && packs.length === 0 && typeof data.dir === 'string' && data.dir.length > 0) {
      hints.push(h('p', { key: 'note', style: hintStyle }, tr('card.emptyHint', { dir: data.dir })))
    }
    if (currentBroken) {
      hints.push(h('p', { key: 'brk', style: hintStyle }, tr('card.brokenSelected', { id: current })))
    }

    return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', padding: '4px 0 2px' } }, [
      h('div', { key: 'row', style: rowStyle }, [
        h('span', { key: 'label', style: labelStyle }, tr('card.label')),
        h('div', { key: 'group', style: { display: 'flex', alignItems: 'center', gap: '8px' } }, [
          h('div', { key: 'picker', style: { position: 'relative' } }, [
            h('button', {
              key: 'toggle',
              type: 'button',
              disabled: busy,
              onClick: function () { setOpen(!open) },
              style: buttonStyle,
            }, [
              h('span', { key: 'value' }, currentLabel),
              h('span', { key: 'caret', style: { opacity: 0.55, fontSize: '11px' } }, busy ? '…' : '▾'),
            ]),
            open ? h('div', { key: 'menu', style: menuStyle }, body) : null,
          ]),
          h('button', {
            key: 'reset',
            type: 'button',
            disabled: busy,
            onClick: restore,
            title: tr('card.resetHint', { label: DEFAULT_LABEL }),
            style: resetStyle,
          }, tr('card.reset')),
        ]),
      ]),
      hints.length > 0
        ? h('div', { key: 'hints', style: { display: 'flex', flexDirection: 'column', gap: '2px' } }, hints)
        : null,
    ])
  }

  var disposeRegistration = ctx.slots.inject('plugins.bundle.config', function () {
    return ctx.slots.register({ name: 'plugins.bundle.config', key: 'compact-region' }, SettingsCard)
  })
  ctx.effect(function () {
    return function () {
      try { disposeRegistration() } catch (error) {}
    }
  })
}
