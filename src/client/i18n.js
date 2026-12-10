// 设置面板自己那一行文案的多语言。摘要指令由语言包决定，跟这里无关：
// 这里是「你能不能找到这个设置项」，必须跟着 DSH 的界面语言走。
export const LOCALE_NS = 'compact-region'
export const SETTINGS_TEXT = {
  zh: {
    'card.label': '摘要语言',
    'card.reset': '重置',
    'card.loading': '正在读取…',
    'card.empty': '目录里还没有语言包',
    'card.unavailable': '不可用',
    'card.unparsable': '这个文件解析不了：{reason}',
    'card.configBroken': '当前配置读不出来，已回退默认值。{reason}',
    'card.emptyHint': '还没有语言包。把一个 JSON 文件放进 {dir}，文件名就是它的语言名。',
    'card.brokenSelected': '当前选中的「{id}」不可用，压缩时会回退到默认值。',
    'card.resetHint': '把当前值改回代码里的默认值（{label}）',
    'error.connection': 'connection 不可用',
    'error.read': '读取失败',
    'error.staleHost': '宿主这一半还是旧版本，重启 DSH 之后才能读到语言包目录。',
    'error.host': '暂时读不到宿主那边：{message}',
  },
  en: {
    'card.label': 'Summary language',
    'card.reset': 'Reset',
    'card.loading': 'Loading…',
    'card.empty': 'No language packs in this folder yet',
    'card.unavailable': 'Unavailable',
    'card.unparsable': 'This file cannot be parsed: {reason}',
    'card.configBroken': 'The saved setting could not be read, so the default is in use. {reason}',
    'card.emptyHint': 'No language pack yet. Put a JSON file in {dir}; its file name becomes the language name.',
    'card.brokenSelected': 'The selected “{id}” is unusable, so compaction falls back to the default.',
    'card.resetHint': 'Put the value back to the default in code ({label})',
    'error.connection': 'connection is unavailable',
    'error.read': 'read failed',
    'error.staleHost': 'The host half is still an older build. Restart DSH to read the language folder.',
    'error.host': 'Cannot reach the host half yet: {message}',
  },
}

/** 填 `{name}` 占位符；缺值时保留原样，方便一眼看出哪个变量漏了。 */
function fill(text, values) {
  return String(text).replace(/\{(\w+)\}/g, function (whole, name) {
    if (values === null || values === undefined) return whole
    var value = values[name]
    return value === undefined ? whole : String(value)
  })
}

/** 取一条面板文案：界面语言没有的词条回落到英文，绝不把键名甩到脸上。 */
export function makeTranslator(seat) {
  return function (key, values) {
    var text
    try {
      text = typeof seat === 'function' ? seat(key) : undefined
    } catch (error) {
      text = undefined
    }
    if (typeof text !== 'string' || text.length === 0 || text === key) {
      // locale 服务没给出译文时，退到页面自己的语言标记 —— 它才是
      // 「DSH 现在是什么界面语言」最直接的那个答案。
      var dict = SETTINGS_TEXT[documentLanguage()] ?? SETTINGS_TEXT.en
      text = dict[key] !== undefined ? dict[key] : SETTINGS_TEXT.en[key]
    }
    if (typeof text !== 'string' || text.length === 0) text = key
    return fill(text, values)
  }
}

/** 页面当前的界面语言，只看主语言标签：zh-CN 和 zh 算同一种。 */
function documentLanguage() {
  var tag = ''
  try {
    tag = String(document.documentElement.lang || '')
    if (tag.length === 0) tag = String(navigator.language || '')
  } catch (error) {
    tag = ''
  }
  var primary = tag.toLowerCase().split('-')[0]
  return SETTINGS_TEXT[primary] !== undefined ? primary : 'en'
}

// 插件自己的界面文案（按钮、弹窗、卡片）由语言包决定，用户可以自己翻译。
// 这里是英文兜底，保证第一帧就有字可显示，不必等宿主回话。
export const FALLBACK_UI = {
  loading: 'Loading…',
  loadingTurns: 'Loading selectable turns…',
  retryLoad: 'Retry',
  summaryEmpty: '(the summary is empty)',
  expand: 'Click to expand the full text',
  collapse: 'Click to collapse',
  compressedSuffix: ' messages compressed',
  viewLog: 'View the conversation log',
  thinking: 'Reasoning',
  toolCall: 'Tool call',
  toolOutput: 'Tool output',
  toolRead: 'Read',
  toolWrite: 'Write',
  toolEdit: 'Edit',
  toolRun: 'Run command',
  toolSearch: 'Search',
  output: 'Output',
  noResult: '(no output returned)',
  fragmentBadge: 'Part of this turn is compressed',
  turnError: 'This turn did not complete',
  cardSlot: 'Card',
  turnSlot: 't',
  none: 'None',
  noneTurns: 'No turns selected',
  countTurns: '{n} turns selected',
  rangeTurns: '{n} selected ({from}…{to})',
  startHere: 'Start compressing here',
  compress: 'Compress',
  compressArrow: '⤵ Compress',
  cancel: 'Cancel',
  apply: 'Apply',
  previewTitle: 'Compression preview',
  previewMeta: 'seq {from}..{to} · {n} entries replaced',
  regenerate: 'Regenerate',
  regenerating: 'Regenerating…',
  generating: 'Generating the summary…',
  applying: 'Applying…',
  archiveTitle: 'Compressed conversation log',
  archiveItems: '{n} items',
  archiveEmpty: '(no messages to show)',
  archiveContext: 'Context',
  archiveButton: 'Compressed log',
  errConnection: 'connection is unavailable',
  errRead: 'read failed',
  errBadArchiveRef: 'Cannot parse the archive reference: {ref}',
  errGenerate: 'generation failed',
  errApply: 'write failed',
  errSelectionChanged: 'The selected range changed. Generate a new preview.',
  errRange: 'range failed: {message}',
  errSummary: 'summary failed: {message}',
  errRequest: 'request failed: {message}',
  errNotContiguous: 'the selection must be contiguous',
  gapNotice: '{n} missing inside the selection',
  jumpToGap: 'Jump to the gap',
  gapNotLoaded: 'That slot is not on screen yet — scroll up to load it',
  mapCardMeta: '{n} messages compressed',
  mapTurnMeta: 'ordinary turn',
  mapGoalMeta: 'goal round (continued automatically)',
  mapSingleCard: 'a single card cannot be compressed',
  mapUnloaded: 'no preview for this turn',
  quickSelect: 'Quick select',
  errInvalidRange: 'invalid range',
  errLanguageDir: 'cannot read the language folder',
}


export function createUiText(React) {
  var UI_TEXT = {}
  var uiListeners = new Set()

  function uiText(key, values) {
    var text = UI_TEXT[key]
    if (typeof text !== 'string' || text.length === 0) text = FALLBACK_UI[key]
    if (typeof text !== 'string' || text.length === 0) text = key
    return fill(text, values)
  }

  /** 换一套界面文案；已经画出来的组件通过下面的订阅重画。 */
  function applyUiText(map) {
    if (map === null || typeof map !== 'object') return
    UI_TEXT = map
    notifyUi()
  }

  function notifyUi() {
    uiListeners.forEach(function (listener) {
      try {
        listener()
      } catch (error) {}
    })
  }

  /** 让组件跟着界面文案一起重画。 */
  function useUiRevision() {
    var revision = React.useState(0)
    React.useEffect(function () {
      var listener = function () {
        revision[1](function (n) { return n + 1 })
      }
      uiListeners.add(listener)
      return function () {
        uiListeners.delete(listener)
      }
    }, [])
  }
  return { uiText, applyUiText, notifyUi, useUiRevision }
}
