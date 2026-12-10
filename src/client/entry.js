import { ARCHIVE_KIND, archiveAddress } from './addresses.js'
import { createArchivePane } from './archive-pane.js'
import { CARD_KIND, cardDefinition, createCardView } from './card.js'
import { createBridge } from './entry-button.js'
import { createHiding, hidingCss } from './hiding.js'
import { createUiText, LOCALE_NS, SETTINGS_TEXT, makeTranslator } from './i18n.js'
import { installSettingsCard } from './settings.js'
import { CARD_CSS, SELECT_STYLE } from './styles.js'
import { createSelection } from './selection/controller.js'

/* compact-region — Client half.
 *
 * Renders checkpoint cards, provides contiguous turn selection and editable
 * compaction previews, hides replaced turns, and exposes their archive.
 * Registrations and DOM integrations are disposed with the plugin; optional
 * UI registration failures should leave the chat's default rendering intact.
 */

window.__ModuleLoader__.load({
  id: 'compact-region',
  factory: (require) => {
    'use strict'

    var React = require('react')
    var ReactDOM = require('react-dom')
    var h = React.createElement
    var { uiText, applyUiText, notifyUi, useUiRevision } = createUiText(React)
    var CardView = createCardView({ React, h, uiText, useUiRevision })
    var ArchivePane = createArchivePane({ React, h, uiText, CardView })

    return {
      name: 'compact-region',
      inject: ['uiConversation', 'slots', 'connection', 'sessions'],
      apply: function (ctx) {
        var hiding = createHiding(ctx)
        var selection = createSelection(ctx, { uiText, refreshHiding: hiding.refresh })
        var disposals = []
        var active = true
        var bootController = new AbortController()
        // 面板文案跟着 DSH 的界面语言走。locale 服务缺席的旧版本上退回英文，
        // 而不是让整个客户端插件装不上——聊天界面比面板重要。
        var tr = makeTranslator(undefined)
        disposals.push(ctx.inject(['locale'], function (scope) {
          var locale = scope.get('locale')
          if (locale === undefined || locale === null || typeof locale.register !== 'function') return undefined
          var dispose = locale.register(LOCALE_NS, SETTINGS_TEXT)
          if (typeof locale.bind === 'function') tr = makeTranslator(locale.bind(LOCALE_NS))
          return dispose
        }))
        var cardStyle = null
        function paintStyle() {
          if (cardStyle !== null) cardStyle.textContent = CARD_CSS + SELECT_STYLE + hidingCss(uiText)
        }
        // Observe only the locale attribute; disconnect on HMR/unload.
        if (typeof MutationObserver === 'function') {
          var observer = new MutationObserver(function () {
            if (active) { notifyUi(); paintStyle() }
          })
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
          disposals.push(() => observer.disconnect())
        }
        // 先按已保存的语言取一次界面文案，别让第一帧停在英文上。
        try {
          var boot = ctx.get('connection')
          if (boot !== undefined && boot !== null && boot.rpc !== undefined) {
            boot.rpc.call('/compact-region', 'ui', {}, bootController.signal).then(function (result) {
              if (active && result?.ok && result.value && typeof result.value === 'object') {
                applyUiText(result.value.ui)
                paintStyle()
              }
            }).catch(function () {})
          }
        } catch (error) {}
        try {
          cardStyle = document.createElement('style')
          cardStyle.dataset.plugin = 'compact-region'
          paintStyle()
          document.head.appendChild(cardStyle)
        } catch (error) {
          cardStyle = null
        }
        var settingsDispose = null
        try {
          settingsDispose = installSettingsCard(ctx, tr, { React, h, applyUiText: map => { applyUiText(map); paintStyle() }, useUiRevision })
        } catch (error) {
          // 面板是可选装饰：画不出来也不能影响聊天界面。
          settingsDispose = null
        }
        try {
          disposals.push(
            ctx.inject(['uiConversation'], function (scope) {
              var ui = scope.get('uiConversation')
              if (!ui || !ui.events) return undefined
              return ui.events.register(cardDefinition())
            })
          )
        } catch (error) {
          // Keep the default rendering when registration fails.
        }
        try {
          disposals.push(
            ctx.slots.inject('conversation.chat.node', function () {
              return ctx.slots.register({ name: 'conversation.chat.node', key: CARD_KIND }, function CardEntry(cardProps) {
                var sessionId = cardProps.sessionId
                return h(CardView, Object.assign({}, cardProps, {
                  onArchive: function (data) {
                    var sidebar = ctx.get('sidebarRight')
                    if (sidebar === undefined || typeof sidebar.openResource !== 'function' || typeof sessionId !== 'string') return
                    if (typeof data.start !== 'number' || typeof data.end !== 'number') return
                    sidebar.openResource(archiveAddress(sessionId, data.start, data.end, data.checkpointSeq))
                  }
                }))
              })
            })
          )
        } catch (error) {
          // Keep the unknown-surface fallback when the renderer cannot register.
        }
        try {
          disposals.push(
            ctx.inject(['sidebarRightTabs'], function (scope) {
              return scope.sidebarRightTabs.register({
                id: 'compact-region',
                kind: ARCHIVE_KIND,
                patterns: ['dsh-resource://' + ARCHIVE_KIND + '/**'],
                priority: 'builtin',
                canOpen: function (address) {
                  return typeof address === 'string' && address.indexOf('dsh-resource://' + ARCHIVE_KIND + '/') === 0
                },
                title: function () {
                  return uiText('archiveButton')
                }
              })
            })
          )
        } catch (error) {
          // Without the tab the archive button stays disabled.
        }
        try {
          disposals.push(
            ctx.slots.inject('sidebar.right.pane.tab', function () {
              return ctx.slots.register({ name: 'sidebar.right.pane.tab', key: 'compact-region' }, function PaneEntry(paneProps) {
                return h(ArchivePane, Object.assign({ ctx: ctx }, paneProps))
              })
            })
          )
        } catch (error) {
          // Pane registration is optional.
        }
        // Retain the old numeric-range manual hook; top-level and nested cards carry their event identity.
        var openArchive = function (sessionId, start, end) {
          var sidebar = ctx.get('sidebarRight')
          if (!active || sidebar === undefined || typeof sidebar.openResource !== 'function') return false
          sidebar.openResource(archiveAddress(sessionId, start, end))
          return true
        }
        window.__compactRegionOpenArchive = openArchive
        disposals.push(() => {
          if (window.__compactRegionOpenArchive === openArchive) delete window.__compactRegionOpenArchive
        })
        try {
          var Bridge = createBridge(selection, hiding, { React, ReactDOM, h, uiText, useUiRevision })
          // Unlike the main header, the session-scoped input dock also renders in
          // the embedded right-sidebar Conversation, inside its own scrollport.
          disposals.push(
            ctx.slots.inject('conversation.input.dock', function () {
              return ctx.slots.register({ name: 'conversation.input.dock', id: 'compact-region-controls', order: 1000 }, Bridge)
            })
          )
        } catch (error) {
          // Without the portal host the per-message button is unavailable.
        }
        return function () {
          active = false
          bootController.abort()
          try { if (settingsDispose !== null) settingsDispose() } catch (error) {}
          try { selection.dispose() } catch (error) {}
          try { hiding.dispose() } catch (error) {}
          try { if (cardStyle !== null) cardStyle.remove() } catch (error) {}
          for (var i = 0; i < disposals.length; i += 1) {
            try {
              if (typeof disposals[i] === 'function') disposals[i]()
            } catch (error) {}
          }
        }
      }
    }
  }
})
