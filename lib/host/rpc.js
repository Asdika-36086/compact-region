export const CHANNEL = '/compact-region'

function isOwnerPeer(peer) {
  return peer !== null && typeof peer === 'object' && !Array.isArray(peer) &&
    peer.principal !== null && typeof peer.principal === 'object' && peer.principal.kind === 'owner'
}

/**
 * Serve the Connection RPC protocol directly on the host web server.
 *
 * `connection.rpc.handle` registers through the Context that owns the service,
 * and in this build that Context does not carry `webServer`, so the channel is
 * never mounted (every plugin request becomes a static 405). Registering the
 * prefix ourselves and reusing `connection.admit` keeps exactly the same
 * Host/Origin and token admission while making the route reachable.
 */
export function serveRpc(webServer, connection, handler) {
  return webServer.register({
    kind: 'prefix',
    path: CHANNEL,
    auth: 'required',
    handler: async (req, res, peer) => {
      let status = 403
      let admitted = false
      if (peer !== undefined) {
        admitted = isOwnerPeer(peer)
      } else {
        // DSH 0.3+ 的 webServer 已按路由策略完成鉴权并把 peer 传给 handler；
        // 只有它没给 peer 时（旧版 webServer），才自己走 connection.admit。
        try {
          const admission = typeof connection?.admit === 'function' ? connection.admit(req) : undefined
          if (admission !== null && typeof admission === 'object' && !Array.isArray(admission)) {
            if (typeof admission.then === 'function') {
              // Reject asynchronous admission without leaving a rejected promise unhandled.
              Promise.resolve(admission).catch(() => {})
            } else if ('rejection' in admission) {
              if (admission.rejection === 401 || admission.rejection === 403) status = admission.rejection
            } else {
              admitted = Object.hasOwn(admission, 'peer') && isOwnerPeer(admission.peer)
            }
          }
        } catch {
          // Missing, throwing, or malformed admission fails closed.
        }
      }
      if (!admitted) {
        res.writeHead(status)
        res.end(status === 401 ? 'unauthorized' : 'forbidden')
        return
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      const endpoint = url.pathname.startsWith(CHANNEL + '/') ? url.pathname.slice(CHANNEL.length + 1) : ''
      if (req.method !== 'POST' || endpoint.length === 0 || endpoint.split('/').some((part) => part === '' || part === '.' || part === '..')) {
        res.writeHead(404)
        res.end('not found')
        return
      }
      const contentType = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      if (contentType !== 'application/json') {
        res.writeHead(415)
        res.end('content type must be application/json')
        return
      }
      let raw = ''
      try {
        for await (const chunk of req) {
          raw += chunk
          if (raw.length > 8 * 1024 * 1024) throw new Error('body too large')
        }
      } catch (error) {
        res.writeHead(400)
        res.end('body read failed')
        return
      }
      let message
      try {
        message = JSON.parse(raw)
      } catch (error) {
        res.writeHead(400)
        res.end('body is not JSON')
        return
      }
      const rpcId = message !== null && typeof message === 'object' && typeof message.rpcId === 'string' ? message.rpcId : ''
      if (rpcId === '' || message.type !== 'client-request' || message.method !== endpoint) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({
          type: 'server-response',
          rpcId,
          result: { ok: false, error: { code: 'gateway/bad-request', message: 'invalid client-request message', details: {} } },
        }))
        return
      }
      let result
      try {
        result = await handler(endpoint, message.payload)
      } catch (error) {
        result = { ok: false, error: { code: 'compact-region/failed', message: String(error?.message ?? error), details: {} } }
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ type: 'server-response', rpcId, result }))
    },
  })
}
