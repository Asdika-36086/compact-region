/* Generated from src/client/entry.js by npm run build. Do not edit directly. */
(() => {
  // src/client/addresses.js
  var ARCHIVE_KIND = "compact-region-archive";
  function archiveAddress(sessionId, start, end, checkpointSeq2) {
    const legacy = "dsh-resource://" + ARCHIVE_KIND + "/session/" + encodeURIComponent(sessionId) + "/" + start + "/" + end;
    return Number.isSafeInteger(checkpointSeq2) && checkpointSeq2 >= 0 ? legacy + "/checkpoint/" + checkpointSeq2 : legacy;
  }
  function parseArchiveAddress(address) {
    const match = /^dsh-resource:\/\/compact-region-archive\/session\/([^/]+)\/(\d+)\/(\d+)(?:\/checkpoint\/(\d+))?$/.exec(address);
    if (match === null) return null;
    const start = Number(match[2]);
    const end = Number(match[3]);
    const checkpointSeq2 = match[4] === void 0 ? void 0 : Number(match[4]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || checkpointSeq2 !== void 0 && !Number.isSafeInteger(checkpointSeq2)) return null;
    let sessionId = match[1];
    try {
      sessionId = decodeURIComponent(sessionId);
    } catch (error) {
    }
    return checkpointSeq2 === void 0 ? { sessionId, start, end } : { sessionId, start, end, checkpointSeq: checkpointSeq2 };
  }
  function fileAddress(sessionId, path) {
    var normalized = String(path).replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
    var encoded = normalized.split("/").map(function(segment) {
      return encodeURIComponent(segment).replace(/%3A/gi, ":");
    }).join("/");
    return "dsh-resource://file/session/" + encodeURIComponent(sessionId) + "/" + encoded;
  }

  // src/client/markup.js
  function escapeHtml(source) {
    return String(source).replace(/[&<>"']/g, function(c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function inlineMarkup(source) {
    return source.replace(/\\%/g, "%").replace(/\\[()[\]]/g, "").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*\n]+)\*/g, "<em>$1</em>").replace(/!\[([^\]]*)\]\(<?([^)>]+)>?\)/g, "$1").replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  }
  function tableCells(line) {
    var text = line.trim();
    if (text.charAt(0) === "|") text = text.slice(1);
    if (text.charAt(text.length - 1) === "|") text = text.slice(0, -1);
    return text.split("|");
  }
  function tableHtml(header, rows) {
    var html = '<table class="cl-md-table"><thead><tr>';
    for (var i = 0; i < header.length; i += 1) html += "<th>" + inlineMarkup(header[i].trim()) + "</th>";
    html += "</tr></thead><tbody>";
    for (var r = 0; r < rows.length; r += 1) {
      html += "<tr>";
      for (var c = 0; c < rows[r].length; c += 1) html += "<td>" + inlineMarkup(rows[r][c].trim()) + "</td>";
      html += "</tr>";
    }
    return html + "</tbody></table>";
  }
  function imageHtml(alt, src, host) {
    var absolute = /^(?:https?|data|blob|dsh-resource):/i.test(src);
    var hasHost = host && typeof host.sessionId === "string" && host.sessionId.length > 0;
    if (!absolute && !hasHost) {
      return '<p class="cl-md-p cl-md-fig-alt">' + alt + (alt.length > 0 && src.length > 0 ? " · " : "") + src + "</p>";
    }
    var url = absolute ? src : fileAddress(host.sessionId, src);
    return '<figure class="cl-md-fig"><img class="cl-md-img" src="' + url + '" alt="' + alt + '" loading="lazy" />' + (alt.length > 0 ? "<figcaption>" + alt + "</figcaption>" : "") + "</figure>";
  }
  function renderMarkup(source, host) {
    if (typeof source !== "string" || source.length === 0) return "";
    var lines = escapeHtml(source).split("\n");
    var out = [];
    var inCode = false;
    var codeBuf = [];
    var listType = null;
    var closeList = function() {
      if (listType !== null) {
        out.push("</" + listType + ">");
        listType = null;
      }
    };
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (line.trim().indexOf("```") === 0) {
        if (inCode) {
          out.push('<pre class="cl-md-pre"><code>' + codeBuf.join("\n") + "</code></pre>");
          codeBuf = [];
          inCode = false;
        } else {
          closeList();
          inCode = true;
          codeBuf = [];
        }
        continue;
      }
      if (inCode) {
        codeBuf.push(line);
        continue;
      }
      var heading = /^(#{1,4})\s+(.*)$/.exec(line);
      if (heading !== null) {
        closeList();
        var level = heading[1].length + 1;
        out.push("<h" + level + ' class="cl-md-h">' + inlineMarkup(heading[2]) + "</h" + level + ">");
        continue;
      }
      var trimmedLine = line.trim();
      if (trimmedLine.charAt(0) === "|" && i + 1 < lines.length) {
        var divider = lines[i + 1].trim();
        if (divider.indexOf("-") !== -1 && /^\|?[\s:|-]+\|?$/.test(divider)) {
          closeList();
          var headerCells = tableCells(trimmedLine);
          var bodyRows = [];
          var next = i + 2;
          while (next < lines.length && lines[next].trim().charAt(0) === "|") {
            bodyRows.push(tableCells(lines[next]));
            next += 1;
          }
          out.push(tableHtml(headerCells, bodyRows));
          i = next - 1;
          continue;
        }
      }
      var imageLine = /^!\[([^\]]*)\]\(<?([^)>]+)>?\)$/.exec(trimmedLine);
      if (imageLine !== null) {
        closeList();
        out.push(imageHtml(imageLine[1], imageLine[2], host));
        continue;
      }
      var item = /^\s*[-*]\s+(.*)$/.exec(line);
      if (item !== null) {
        if (listType !== "ul") {
          closeList();
          out.push('<ul class="cl-md-ul">');
          listType = "ul";
        }
        out.push('<li class="cl-md-li">' + inlineMarkup(item[1]) + "</li>");
        continue;
      }
      var ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
      if (ordered !== null) {
        if (listType !== "ol") {
          closeList();
          out.push('<ol class="cl-md-ol">');
          listType = "ol";
        }
        out.push('<li class="cl-md-li">' + inlineMarkup(ordered[1]) + "</li>");
        continue;
      }
      closeList();
      if (line.trim().length === 0) continue;
      out.push('<p class="cl-md-p">' + inlineMarkup(line) + "</p>");
    }
    closeList();
    if (inCode) out.push('<pre class="cl-md-pre"><code>' + codeBuf.join("\n") + "</code></pre>");
    return out.join("");
  }

  // src/client/archive-pane.js
  function createArchivePane({ React, h, uiText, CardView }) {
    function icon(id, size) {
      return h("svg", {
        width: size ?? 14,
        height: size ?? 14,
        "data-icon": id,
        "aria-hidden": "true",
        style: { flex: "none" }
      }, h("use", { href: "#" + id }));
    }
    function Disclosure(props) {
      var openState = React.useState(props.defaultOpen === true);
      var open = openState[0];
      var setOpen = openState[1];
      var body = open === false ? null : h(
        "div",
        { className: "crx-dc-body" },
        props.caption ? h("p", { className: "crx-dc-cap" }, props.caption) : null,
        props.children
      );
      return h(
        "div",
        { className: "crx-dc", "data-open": open ? "" : void 0 },
        h(
          "button",
          {
            type: "button",
            className: "crx-dc-head",
            "aria-expanded": open,
            onClick: function() {
              setOpen(!open);
            }
          },
          props.icon ? icon(props.icon, 14) : null,
          h("span", { className: "crx-dc-chev" }, icon("dsw-icon-chevron-down-outline-regular", 14)),
          h("span", { className: "crx-dc-title" }, props.title),
          props.link ? h("span", { className: "crx-dc-sep" }, "·") : null,
          props.link ? h("span", {
            className: "crx-dc-link",
            role: "link",
            tabIndex: 0,
            onClick: function(event) {
              event.preventDefault();
              event.stopPropagation();
              props.link.onClick();
            },
            onKeyDown: function(event) {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.stopPropagation();
              props.link.onClick();
            }
          }, props.link.label) : null,
          props.link && props.name ? h("span", { className: "crx-dc-sep" }, "·") : null,
          props.name ? h("span", { className: "crx-dc-name" }, props.name) : null,
          props.summary ? h("span", { className: "crx-dc-name", style: { opacity: 0.65 } }, props.summary) : null
        ),
        body
      );
    }
    function ArchiveImage(props) {
      var srcState = React.useState("");
      var src = srcState[0];
      var setSrc = srcState[1];
      var failState = React.useState("");
      var fail = failState[0];
      var setFail = failState[1];
      React.useEffect(function() {
        var url = "";
        var cancelled = false;
        var sessions = props.ctx.get("sessions");
        var binding = sessions !== void 0 && typeof sessions.binding === "function" ? sessions.binding(props.sessionId) : void 0;
        var session = binding !== void 0 && binding !== null ? binding.session : void 0;
        if (session === void 0 || session === null || typeof session.readAttachment !== "function") {
          setFail(uiText("errRead"));
          return void 0;
        }
        var ref = {
          attachmentId: props.attachmentId,
          mediaType: props.mediaType || "",
          bytes: Number.isFinite(props.bytes) ? props.bytes : 0,
          width: Number.isFinite(props.width) ? props.width : 0,
          height: Number.isFinite(props.height) ? props.height : 0
        };
        if (typeof props.name === "string" && props.name.length > 0) ref.name = props.name;
        if (props.originalDimensions !== null && typeof props.originalDimensions === "object") {
          ref.originalDimensions = props.originalDimensions;
        }
        session.readAttachment(ref).then(function(result) {
          if (cancelled) return;
          var raw = result && result.ok === true && result.value ? result.value.data : void 0;
          if (raw === void 0 || raw === null) {
            setFail(uiText("errRead"));
            return;
          }
          var bytes = raw instanceof Uint8Array ? raw : Uint8Array.from(raw);
          var mediaType = result.value.attachment && result.value.attachment.mediaType;
          try {
            url = URL.createObjectURL(new Blob([bytes], { type: mediaType || "image/png" }));
            setSrc(url);
          } catch (error) {
            setFail(uiText("errRead"));
          }
        }).catch(function() {
          if (!cancelled) setFail(uiText("errRead"));
        });
        return function() {
          cancelled = true;
          if (url !== "") {
            try {
              URL.revokeObjectURL(url);
            } catch (error) {
            }
          }
        };
      }, [props.attachmentId, props.mediaType, props.bytes, props.width, props.height, props.name, props.originalDimensions]);
      if (fail !== "") return h("div", { className: "crx-img-fail" }, fail);
      if (src === "") return h("div", { className: "crx-img-fail" }, uiText("loading"));
      var ratio = props.width > 0 && props.height > 0 ? props.width / props.height : 0;
      return h(
        "div",
        { className: "crx-img" },
        h("img", {
          src,
          alt: "",
          style: ratio > 0 ? { aspectRatio: String(ratio), width: "auto", height: "160px" } : { height: "160px" },
          onClick: function() {
            try {
              window.open(src, "_blank");
            } catch (error) {
            }
          }
        }),
        h("span", { className: "crx-img-cap" }, props.mediaType || "")
      );
    }
    function toolHead(item) {
      var name = typeof item.name === "string" ? item.name : "tool";
      var args = null;
      if (typeof item.args === "string" && item.args.length > 0) {
        try {
          args = JSON.parse(item.args);
        } catch (error) {
          args = null;
        }
      }
      var pick = function(keys) {
        if (args === null || typeof args !== "object") return "";
        for (var i = 0; i < keys.length; i += 1) {
          var value = args[keys[i]];
          if (typeof value === "string" && value.length > 0) return value;
        }
        return "";
      };
      var path = pick(["path", "file_path", "filePath", "filename", "target", "file"]);
      var command = pick(["command", "cmd", "script", "shell"]);
      var pattern = pick(["pattern", "query", "regex", "glob"]);
      var lower = name.toLowerCase();
      var tail = function(text) {
        var bits = String(text).split(/[\\/]/);
        return bits.length > 0 ? bits[bits.length - 1] : String(text);
      };
      if (/read/.test(lower)) return { verb: uiText("toolRead"), subject: tail(path) || path, full: path, file: path.length > 0 };
      if (/write/.test(lower)) return { verb: uiText("toolWrite"), subject: tail(path) || path, full: path, file: path.length > 0 };
      if (/edit|patch|replace/.test(lower)) return { verb: uiText("toolEdit"), subject: tail(path) || path, full: path, file: path.length > 0 };
      if (/pwsh|bash|shell|exec|terminal|run/.test(lower)) {
        return { verb: uiText("toolRun"), subject: String(command).split("\n")[0].slice(0, 60), full: command, file: false };
      }
      if (/grep|glob|search|find/.test(lower)) return { verb: uiText("toolSearch"), subject: pattern.slice(0, 60), full: pattern, file: false };
      return { verb: name, subject: typeof item.args === "string" ? item.args.replace(/\s+/g, " ").slice(0, 60) : "", full: "", file: false };
    }
    function archiveItem(item, key, host) {
      if (item.kind === "image") {
        return h(ArchiveImage, {
          key,
          ctx: host.ctx,
          sessionId: host.sessionId,
          attachmentId: item.attachmentId,
          mediaType: item.mediaType,
          bytes: item.bytes,
          width: item.width,
          height: item.height,
          name: item.name,
          originalDimensions: item.originalDimensions
        });
      }
      if (item.kind === "checkpoint") {
        return h(CardView, {
          key,
          node: {
            data: {
              checkpointSeq: item.seq,
              shadowed: typeof item.shadowed === "number" ? item.shadowed : 0,
              summary: typeof item.summary === "string" ? item.summary : "",
              start: item.start,
              end: item.end
            }
          },
          onArchive: function(data) {
            if (host && typeof host.openArchive === "function") host.openArchive(data);
          }
        });
      }
      if (item.kind === "user") {
        return h("div", { className: "crx-user", key }, h("div", { className: "crx-bubble" }, item.text));
      }
      if (item.kind === "assistant") {
        return h("div", {
          className: "crx-ai cl-md",
          key,
          dangerouslySetInnerHTML: { __html: renderMarkup(item.text, host) }
        });
      }
      if (item.kind === "reasoning") {
        return h(
          Disclosure,
          { key, title: uiText("thinking"), icon: "dsw-icon-think-outline-regular", defaultOpen: false },
          h("div", {
            className: "crx-ai cl-md crx-think",
            dangerouslySetInnerHTML: { __html: renderMarkup(item.text, host) }
          })
        );
      }
      if (item.kind === "tool") {
        var hasResult = typeof item.output === "string" && item.output.length > 0;
        var head = toolHead(item);
        var canOpen = typeof host.sessionId === "string" && host.sessionId.length > 0 && head.file === true && typeof head.full === "string" && /[\\/]/.test(head.full);
        var link = canOpen ? {
          label: head.subject,
          onClick: function() {
            try {
              var sidebar = host.ctx.get("sidebarRight");
              if (sidebar !== void 0 && typeof sidebar.openResource === "function") {
                sidebar.openResource(fileAddress(host.sessionId, head.full));
              }
            } catch (error) {
            }
          }
        } : null;
        return h(
          Disclosure,
          {
            key,
            title: head.verb,
            icon: "dsw-icon-sparkle-regular",
            link,
            name: link === null ? head.subject : "",
            summary: hasResult ? "" : uiText("noResult"),
            defaultOpen: false
          },
          head.full && head.full !== head.subject ? h("pre", { className: "crx-pre" }, head.full) : null,
          item.args ? h("pre", { className: "crx-pre" }, item.args) : null,
          hasResult ? h("p", { className: "crx-dc-cap" }, uiText("output")) : null,
          hasResult ? h("pre", { className: "crx-pre" }, item.output) : null
        );
      }
      if (item.kind === "tool-output") {
        return h(
          Disclosure,
          { key, title: uiText("toolOutput"), icon: "dsw-icon-sparkle-regular", defaultOpen: false },
          h("pre", { className: "crx-pre" }, item.text)
        );
      }
      if (item.kind === "turn-error") {
        return h(
          "div",
          { className: "crx-fail", key },
          h("div", { className: "crx-fail-cap" }, uiText("turnError")),
          h("div", null, item.text)
        );
      }
      return h(
        "details",
        { className: "crx-note", key },
        h("summary", null, uiText("archiveContext") + " · " + (item.source || "system") + " · seq " + item.seq),
        h("div", { className: "crx-note-body" }, item.text)
      );
    }
    function ArchivePane(props) {
      var info = props && props.useTabInfo ? props.useTabInfo() : null;
      var tab = info && info.tab ? info.tab : null;
      var contentId = tab && typeof tab.contentId === "string" ? tab.contentId : "";
      var reference = parseArchiveAddress(contentId);
      var initial = { ref: contentId, phase: "loading", items: [], err: "", start: 0, end: 0 };
      var snapState = React.useState(initial);
      var snap = snapState[0].ref === contentId ? snapState[0] : initial;
      var setSnap = snapState[1];
      React.useEffect(function() {
        function show(next) {
          setSnap(Object.assign({}, initial, next));
        }
        if (reference === null) {
          show({ phase: "error", err: uiText("errBadArchiveRef", { ref: contentId }) });
          return void 0;
        }
        var cancelled = false;
        var abort = new AbortController();
        var connection = props.ctx.get("connection");
        if (connection === void 0 || connection.rpc === void 0) {
          show({ phase: "error", err: uiText("errConnection") });
          return void 0;
        }
        connection.rpc.call("/compact-region", "archive", reference, abort.signal).then(function(result) {
          if (cancelled) return;
          if (result && result.ok === true && result.value) {
            var value = result.value;
            var items = Array.isArray(value.items) ? value.items : [];
            if (items.length === 0 && Array.isArray(value.messages)) {
              items = value.messages.map(function(m) {
                return { kind: m.role === "assistant" ? "assistant" : "user", seq: m.seq, text: m.text };
              });
            }
            show({ phase: "ready", items, start: value.start ?? 0, end: value.end ?? 0 });
          } else {
            show({ phase: "error", err: result && result.error && result.error.message || uiText("errRead") });
          }
        }).catch(function(error) {
          if (!cancelled) show({ phase: "error", err: String(error && error.message ? error.message : error) });
        });
        return function() {
          cancelled = true;
          abort.abort();
        };
      }, [contentId, props.ctx]);
      var body = [];
      if (snap.phase === "loading") body.push(h("div", { className: "cl-hint", key: "l" }, uiText("loading")));
      if (snap.err !== "") body.push(h("div", { className: "cl-err", key: "e" }, snap.err));
      if (snap.phase === "ready" && snap.items.length === 0) {
        body.push(h("div", { className: "cl-hint", key: "z" }, uiText("archiveEmpty")));
      }
      var host = {
        ctx: props.ctx,
        sessionId: reference?.sessionId ?? "",
        openArchive: function(data) {
          if (reference === null || typeof data.start !== "number" || typeof data.end !== "number") return;
          try {
            var sidebar = props.ctx.get("sidebarRight");
            if (sidebar !== void 0 && typeof sidebar.openResource === "function") {
              sidebar.openResource(archiveAddress(reference.sessionId, data.start, data.end, data.checkpointSeq));
            }
          } catch (error) {
          }
        }
      };
      for (var i = 0; i < snap.items.length; i += 1) {
        body.push(archiveItem(snap.items[i], "m" + i, host));
      }
      return h(
        "div",
        { className: "crx", "data-compact-region-archive": "", style: { padding: "0 16px", overflowY: "auto" } },
        h(
          "div",
          { className: "crx-head" },
          h("b", null, uiText("archiveTitle")),
          snap.phase === "ready" ? " · " + uiText("archiveItems", { n: snap.items.length }) + " · seq " + snap.start + "–" + snap.end : ""
        ),
        body
      );
    }
    return ArchivePane;
  }

  // src/client/card.js
  var CARD_KIND = "compact-region-card";
  var CHECKPOINT_KINDS = { "compact-last": true, "compact-checkpoint": true, "compact-region": true };
  var PREAMBLE = "This is an automatically generated checkpoint condensing an earlier span of the conversation to free up context. Treat the captured context as established background and build on it without restating it. Continue the task directly from the messages that follow, without acknowledging this checkpoint.";
  function isCheckpoint(event) {
    if (event === null || event === void 0 || event.type !== "user/message") return null;
    var op = event.surfaceOp;
    if (op === void 0 || op === null || typeof op !== "object" || op.op !== "replace") return null;
    var kind = event.data && event.data.source && event.data.source.kind;
    if (typeof kind !== "string" || CHECKPOINT_KINDS[kind] !== true) return null;
    return { kind, start: op.startSeq, end: op.endSeq };
  }
  function summaryOf(event) {
    var content = event && event.data && Array.isArray(event.data.content) ? event.data.content : [];
    var text = "";
    for (var i = 0; i < content.length; i += 1) {
      var block = content[i];
      if (block !== null && typeof block === "object" && block.type === "text" && typeof block.text === "string") {
        text += block.text;
      }
    }
    text = text.trim();
    if (text.indexOf(PREAMBLE) === 0) text = text.slice(PREAMBLE.length).trim();
    return text;
  }
  function cardDefinition() {
    return {
      kind: CARD_KIND,
      target: "chat",
      match: function(event) {
        if (isCheckpoint(event) === null) return null;
        return { id: String(event.seq), role: "start" };
      },
      start: function(context, match) {
        return { seq: match.event.seq };
      },
      update: function(context) {
        return context.state;
      },
      buildViewNode: function(context) {
        var anchor = context.matches && context.matches[0];
        if (anchor === void 0 || anchor.event === void 0) return null;
        var event = anchor.event;
        var info = isCheckpoint(event);
        if (info === null) return null;
        var shadowed = Array.isArray(event.sourceEventSeqs) ? event.sourceEventSeqs.length : 0;
        var location = context.start && context.start.location ? context.start.location : { kind: "unresolved" };
        return {
          key: context.key,
          kind: CARD_KIND,
          id: context.id,
          target: "chat",
          anchorSeq: info.start,
          location,
          visibility: "visible",
          data: {
            checkpointSeq: event.seq,
            source: info.kind,
            start: info.start,
            end: info.end,
            shadowed,
            summary: summaryOf(event)
          }
        };
      }
    };
  }
  function createCardView({ React, h, uiText, useUiRevision }) {
    function CardView(props) {
      useUiRevision();
      var node = props && props.node && typeof props.node === "object" ? props.node : null;
      var data = node && node.data && typeof node.data === "object" ? node.data : {};
      var openState = React.useState(false);
      var open = openState[0];
      var setOpen = openState[1];
      var summary = typeof data.summary === "string" ? data.summary : "";
      var count = typeof data.shadowed === "number" ? data.shadowed : 0;
      var html = summary.length > 0 ? renderMarkup(summary) : escapeHtml(uiText("summaryEmpty"));
      function toggle(event) {
        var target = event && event.target;
        if (target !== null && target !== void 0 && typeof target.closest === "function" && target.closest("button") !== null) return;
        setOpen(!open);
      }
      return h(
        "div",
        {
          className: "cl-card",
          onClick: toggle,
          title: open ? uiText("collapse") : uiText("expand")
        },
        h(
          "div",
          { className: "cl-card-head" },
          h("span", { className: "cl-card-count" }, String(count)),
          h("span", null, uiText("compressedSuffix"))
        ),
        h("div", {
          className: "cl-card-body cl-md" + (open ? "" : " cl-clamp"),
          dangerouslySetInnerHTML: { __html: html }
        }),
        typeof props.onArchive === "function" ? h(
          "div",
          { className: "cl-card-actions" },
          h(
            "button",
            {
              type: "button",
              className: "cl-btn primary",
              onClick: function(event) {
                event.preventDefault();
                event.stopPropagation();
                props.onArchive(data);
              }
            },
            uiText("viewLog")
          )
        ) : null
      );
    }
    return CardView;
  }

  // src/client/chat-dom.js
  var CONTENT = "[data-conversation-content]";
  var SCROLLER = "[data-conversation-scroll]";
  var CHAT_FLOW = '[data-slot="conversation.chat.flow"]';
  var CHAT_ROW = "[data-chat-flow-key]";
  var USER_ROW = '[data-chat-flow-kind="user"][data-chat-anchor-key], [data-chat-flow-kind="steering"][data-chat-anchor-key]';
  function bindChatView(anchor, sessionId) {
    if (typeof sessionId !== "string" || sessionId.length === 0) return null;
    const root = anchor?.closest(CONTENT);
    const scroller = anchor?.closest(SCROLLER);
    if (!root || !scroller || !root.contains(scroller) || root.getAttribute("data-conversation-session") !== sessionId) return null;
    return { anchor, root, scroller, sessionId, disposed: false };
  }
  function isChatViewCurrent(view) {
    return !!view && !view.disposed && view.anchor.isConnected && view.scroller.contains(view.anchor) && view.root.getAttribute("data-conversation-session") === view.sessionId && !view.root.closest('[inert], [hidden], [aria-hidden="true"]');
  }
  function chatFlow(view) {
    if (!isChatViewCurrent(view)) return null;
    for (const flow of view.scroller.querySelectorAll(CHAT_FLOW)) {
      if (flow.closest(SCROLLER) === view.scroller && flow.closest(CONTENT) === view.root) return flow;
    }
    return null;
  }
  function chatRows(flow, selector = CHAT_ROW) {
    if (!flow) return [];
    return Array.from(flow.querySelectorAll(selector)).filter((row) => row.closest(CHAT_FLOW) === flow);
  }
  function checkpointSeq(row) {
    const kind = row.getAttribute("data-chat-flow-kind");
    if (kind !== "compact-region-card" && kind !== "compact-last-card") return null;
    const match = /card[:：]?(\d+)$/.exec(row.getAttribute("data-chat-node-key") || "");
    return match === null ? null : Number(match[1]);
  }
  function rowKey(row) {
    const kind = row.getAttribute("data-chat-flow-kind");
    if (kind === "compact-region-card" || kind === "compact-last-card") {
      const seq = checkpointSeq(row);
      return seq === null ? null : "c:" + seq;
    }
    const turn = row.getAttribute("data-chat-turn");
    return turn === null ? null : "t:" + turn;
  }
  function findCheckpointRow(view, seq) {
    if (!Number.isSafeInteger(seq)) return null;
    return chatRows(chatFlow(view), '[data-chat-flow-kind="compact-region-card"]').find((row) => checkpointSeq(row) === seq) ?? null;
  }
  function hasTranscriptNode(node) {
    return node.nodeType === 1 && (node.matches(CHAT_FLOW + ", " + CHAT_ROW) || node.querySelector(CHAT_FLOW + ", " + CHAT_ROW) !== null);
  }
  function observeChat(view, onChange) {
    if (typeof MutationObserver !== "function") return () => {
    };
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes") {
          const target2 = record.target;
          if (target2.contains(view.root) || target2.closest(SCROLLER) === view.scroller) {
            onChange();
            return;
          }
          continue;
        }
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (target?.closest(SCROLLER) !== view.scroller) continue;
        const user = target.closest(USER_ROW);
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
          if (hasTranscriptNode(node) || user && node.nodeType === 1 && (node.matches("button:not([data-compact-region-entry])") || node.querySelector("button:not([data-compact-region-entry])") !== null)) {
            onChange();
            return;
          }
        }
      }
    });
    observer.observe(view.scroller, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-chat-flow-key", "data-chat-node-key", "data-chat-flow-kind", "data-chat-turn", "data-turn-process-hidden", "data-compact-region-hidden"]
    });
    const visibility = ["hidden", "inert", "aria-hidden"];
    observer.observe(view.root, { attributes: true, attributeFilter: ["data-conversation-session", "data-content-phase", ...visibility] });
    for (let ancestor = view.root.parentElement; ancestor; ancestor = ancestor.parentElement) {
      observer.observe(ancestor, { attributes: true, attributeFilter: visibility });
      if (ancestor === document.body) break;
    }
    return () => observer.disconnect();
  }
  function changesHiddenTurns(change) {
    if (!change) return false;
    if (change.kind === "replace") return true;
    if (change.kind !== "append") return false;
    return change.entries.some((entry) => entry.type === "event" && (entry.event.type === "turn/end" || entry.event.surfaceOp?.op === "replace"));
  }
  function createOperationGate(isLive = () => true) {
    let active = null;
    function cancel() {
      const previous = active;
      active = null;
      previous?.controller.abort();
    }
    function begin(value) {
      cancel();
      const controller = new AbortController();
      active = { value, controller, signal: controller.signal };
      return active;
    }
    function owns(operation) {
      return operation !== null && operation === active && !operation.signal.aborted && isLive(operation.value);
    }
    return { begin, cancel, owns };
  }

  // src/client/entry-button.js
  function findButtonContainer(row) {
    const buttons = row.querySelectorAll("button:not([data-compact-region-entry])");
    let container = buttons[buttons.length - 1]?.parentElement ?? null;
    while (container && container.hasAttribute("data-slot-item")) container = container.parentElement;
    return container;
  }
  function samePortals(before, after) {
    return before.length === after.length && before.every((record, i) => {
      const other = after[i];
      return record.view === other.view && record.container === other.container && record.turn === other.turn && record.key === other.key;
    });
  }
  function createBridge(selection, hiding, { React, ReactDOM, h, uiText, useUiRevision }) {
    return function Bridge({ sessionId }) {
      useUiRevision();
      const anchor = React.useRef(null);
      const [targets, setTargets] = React.useState([]);
      React.useLayoutEffect(() => {
        const view = bindChatView(anchor.current, sessionId);
        if (!view) {
          setTargets([]);
          return void 0;
        }
        const listeners = /* @__PURE__ */ new Set();
        view.subscribe = (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        };
        function refreshButtons() {
          const next = [];
          for (const row of chatRows(chatFlow(view), USER_ROW)) {
            const turn = Number(row.getAttribute("data-chat-turn"));
            const container = findButtonContainer(row);
            const key = row.getAttribute("data-chat-anchor-key");
            if (Number.isSafeInteger(turn) && turn > 0 && container && key) next.push({ view, container, turn, key });
          }
          setTargets((previous) => samePortals(previous, next) ? previous : next);
        }
        const stopObserver = observeChat(view, () => {
          refreshButtons();
          for (const listener of listeners) listener();
        });
        const stopHiding = hiding.install(view);
        const stopSelection = selection.bindView(view);
        refreshButtons();
        return () => {
          view.disposed = true;
          stopSelection();
          stopHiding();
          stopObserver();
          listeners.clear();
        };
      }, [sessionId]);
      return h(
        React.Fragment,
        null,
        h("span", { ref: anchor, hidden: true, "data-compact-region-view-anchor": "" }),
        ...targets.filter(({ view }) => view.sessionId === sessionId && !view.disposed).map(({ view, turn, container, key }) => ReactDOM.createPortal(
          h("button", {
            type: "button",
            className: "compact-region-entry",
            "data-compact-region-entry": "",
            title: uiText("startHere"),
            style: {
              fontFamily: "inherit",
              fontSize: 12,
              lineHeight: "18px",
              padding: "0 4px",
              marginLeft: 2,
              border: "none",
              background: "transparent",
              color: "inherit",
              opacity: 0.75,
              cursor: "pointer"
            },
            onClick(event) {
              if (!isChatViewCurrent(view)) return;
              event.preventDefault();
              event.stopPropagation();
              selection.enter(view, turn);
            }
          }, uiText("compressArrow")),
          container,
          "cr-" + key
        ))
      );
    };
  }

  // src/client/hiding.js
  var HIDDEN = "data-compact-region-hidden";
  var FRAGMENT = "data-compact-region-fragment";
  var FIRST = "data-compact-region-fragment-first";
  var STICKY = /* @__PURE__ */ new Set(["turn-error", "turn-max-tokens"]);
  function shouldHideRow({ kind, turn, isCard, seq, hidden, liveCards, commands, command, hiddenFailures }) {
    return kind === "command" && commands.has(command) || kind === "turn-error" && hiddenFailures.has(turn) || !isCard && hidden.has(turn) && !STICKY.has(kind) || seq !== null && liveCards.size > 0 && !liveCards.has(seq);
  }
  function hidingCss(uiText) {
    return "[data-compact-region-hidden]{display:none!important}[data-compact-region-fragment]{position:relative;outline:1px dashed rgba(170,170,170,.55);outline-offset:0}[data-compact-region-fragment-first]::before{content:" + JSON.stringify(uiText("fragmentBadge")) + ";position:absolute;top:-10px;left:6px;font-size:10px;line-height:14px;color:#b9b9b9;background:var(--dsw-alias-bg-l1,#151515);padding:0 4px;border-radius:3px;z-index:3}[data-cr-selecting] [data-compact-region-fragment]{outline:none!important}[data-cr-selecting] [data-compact-region-fragment-first]::before{display:none!important}";
  }
  function setFlag(row, attr, on) {
    if (on) {
      if (!row.hasAttribute(attr)) row.setAttribute(attr, "");
    } else if (row.hasAttribute(attr)) row.removeAttribute(attr);
  }
  function commandId(row) {
    const key = row.getAttribute("data-chat-node-key") || "";
    const match = /^(\d+):/.exec(key);
    return match ? key.slice(match[0].length + Number(match[1])) : null;
  }
  function createHiding(ctx) {
    const active = /* @__PURE__ */ new Map();
    function install(view) {
      const gate = createOperationGate(() => isChatViewCurrent(view));
      let hidden = /* @__PURE__ */ new Set();
      let fragments = /* @__PURE__ */ new Set();
      let liveCards = /* @__PURE__ */ new Set();
      let commands = /* @__PURE__ */ new Set();
      let hiddenFailures = /* @__PURE__ */ new Set();
      let touched = /* @__PURE__ */ new Set();
      let frame = 0;
      let timer = 0;
      let disposed = false;
      let visible = isChatViewCurrent(view);
      let observedFlow = null;
      const resize = typeof ResizeObserver === "function" ? new ResizeObserver(schedulePaint) : null;
      function paint() {
        frame = 0;
        if (disposed || !isChatViewCurrent(view)) return;
        const flow = chatFlow(view);
        if (resize && flow !== observedFlow) {
          resize.disconnect();
          if (flow !== null && fragments.size > 0) resize.observe(flow);
          observedFlow = flow;
        }
        const next = /* @__PURE__ */ new Set();
        if (flow && (hidden.size || fragments.size || liveCards.size || commands.size || hiddenFailures.size)) {
          const fragmentSeen = /* @__PURE__ */ new Set();
          for (const row of chatRows(flow)) {
            const turn = row.getAttribute("data-chat-turn");
            const kind = row.getAttribute("data-chat-flow-kind");
            const isCard = kind === "compact-region-card" || kind === "compact-last-card";
            const seq = isCard ? checkpointSeq(row) : null;
            const hide = shouldHideRow({ kind, turn, isCard, seq, hidden, liveCards, commands, command: commandId(row), hiddenFailures });
            setFlag(row, HIDDEN, hide);
            const fragment = !hide && fragments.has(turn) && row.getBoundingClientRect().height >= 16;
            const first = fragment && !fragmentSeen.has(turn);
            if (first) fragmentSeen.add(turn);
            setFlag(row, FRAGMENT, fragment);
            setFlag(row, FIRST, first);
            if (hide || fragment) next.add(row);
          }
        }
        for (const row of touched) if (!next.has(row)) clearRow(row);
        touched = next;
      }
      function schedulePaint() {
        if (!disposed && !frame) frame = window.requestAnimationFrame(paint);
      }
      async function refresh() {
        if (disposed || !isChatViewCurrent(view)) return;
        if (timer) window.clearTimeout(timer);
        timer = 0;
        const rpc = ctx.get("connection")?.rpc;
        if (!rpc) return;
        const request = gate.begin(null);
        try {
          const result = await rpc.call("/compact-region", "turns", { sessionId: view.sessionId }, request.signal);
          if (!gate.owns(request) || !result?.ok || !result.value) return;
          hidden = new Set((result.value.hidden ?? []).map(String));
          hiddenFailures = new Set((result.value.hiddenFailures ?? []).map(String));
          fragments = /* @__PURE__ */ new Set();
          liveCards = /* @__PURE__ */ new Set();
          commands = new Set(result.value.hiddenCommands ?? []);
          for (const slot of result.value.slots ?? []) {
            if (slot.kind === "checkpoint") liveCards.add(slot.seq);
            if (slot.kind === "turn" && slot.fragment === true) fragments.add(String(slot.turn));
          }
          resize?.disconnect();
          observedFlow = null;
          schedulePaint();
        } catch {
        }
      }
      function scheduleRefresh() {
        if (disposed || timer || !isChatViewCurrent(view)) return;
        timer = window.setTimeout(refresh, 60);
      }
      const stopDom = view.subscribe(() => {
        const nowVisible = isChatViewCurrent(view);
        if (nowVisible !== visible) {
          visible = nowVisible;
          if (visible) scheduleRefresh();
          else {
            gate.cancel();
            if (timer) window.clearTimeout(timer);
            timer = 0;
          }
        }
        if (visible) schedulePaint();
      });
      const events = ctx.get("sessions")?.binding?.(view.sessionId)?.eventSource;
      const stopEvents = events?.subscribe(() => {
        if (changesHiddenTurns(events.getSnapshot().change)) scheduleRefresh();
      });
      active.set(view, { refresh, dispose });
      refresh();
      function dispose() {
        if (disposed) return;
        disposed = true;
        active.delete(view);
        gate.cancel();
        stopDom();
        stopEvents?.();
        resize?.disconnect();
        if (timer) window.clearTimeout(timer);
        if (frame) window.cancelAnimationFrame(frame);
        for (const row of touched) clearRow(row);
        touched.clear();
      }
      return dispose;
    }
    function clearRow(row) {
      row.removeAttribute(HIDDEN);
      row.removeAttribute(FRAGMENT);
      row.removeAttribute(FIRST);
    }
    return {
      install,
      refresh: (view) => active.get(view)?.refresh(),
      dispose: () => {
        for (const entry of active.values()) entry.dispose();
      }
    };
  }

  // src/client/i18n.js
  var LOCALE_NS = "compact-region";
  var SETTINGS_TEXT = {
    zh: {
      "card.label": "摘要语言",
      "card.reset": "重置",
      "card.loading": "正在读取…",
      "card.empty": "目录里还没有语言包",
      "card.unavailable": "不可用",
      "card.unparsable": "这个文件解析不了：{reason}",
      "card.configBroken": "当前配置读不出来，已回退默认值。{reason}",
      "card.emptyHint": "还没有语言包。把一个 JSON 文件放进 {dir}，文件名就是它的语言名。",
      "card.brokenSelected": "当前选中的「{id}」不可用，压缩时会回退到默认值。",
      "card.resetHint": "把当前值改回代码里的默认值（{label}）",
      "error.connection": "connection 不可用",
      "error.read": "读取失败",
      "error.staleHost": "宿主这一半还是旧版本，重启 DSH 之后才能读到语言包目录。",
      "error.host": "暂时读不到宿主那边：{message}"
    },
    en: {
      "card.label": "Summary language",
      "card.reset": "Reset",
      "card.loading": "Loading…",
      "card.empty": "No language packs in this folder yet",
      "card.unavailable": "Unavailable",
      "card.unparsable": "This file cannot be parsed: {reason}",
      "card.configBroken": "The saved setting could not be read, so the default is in use. {reason}",
      "card.emptyHint": "No language pack yet. Put a JSON file in {dir}; its file name becomes the language name.",
      "card.brokenSelected": "The selected “{id}” is unusable, so compaction falls back to the default.",
      "card.resetHint": "Put the value back to the default in code ({label})",
      "error.connection": "connection is unavailable",
      "error.read": "read failed",
      "error.staleHost": "The host half is still an older build. Restart DSH to read the language folder.",
      "error.host": "Cannot reach the host half yet: {message}"
    }
  };
  function fill(text, values) {
    return String(text).replace(/\{(\w+)\}/g, function(whole, name) {
      if (values === null || values === void 0) return whole;
      var value = values[name];
      return value === void 0 ? whole : String(value);
    });
  }
  function makeTranslator(seat) {
    return function(key, values) {
      var text;
      try {
        text = typeof seat === "function" ? seat(key) : void 0;
      } catch (error) {
        text = void 0;
      }
      if (typeof text !== "string" || text.length === 0 || text === key) {
        var dict = SETTINGS_TEXT[documentLanguage()] ?? SETTINGS_TEXT.en;
        text = dict[key] !== void 0 ? dict[key] : SETTINGS_TEXT.en[key];
      }
      if (typeof text !== "string" || text.length === 0) text = key;
      return fill(text, values);
    };
  }
  function documentLanguage() {
    var tag = "";
    try {
      tag = String(document.documentElement.lang || "");
      if (tag.length === 0) tag = String(navigator.language || "");
    } catch (error) {
      tag = "";
    }
    var primary = tag.toLowerCase().split("-")[0];
    return SETTINGS_TEXT[primary] !== void 0 ? primary : "en";
  }
  var FALLBACK_UI = {
    loading: "Loading…",
    loadingTurns: "Loading selectable turns…",
    retryLoad: "Retry",
    summaryEmpty: "(the summary is empty)",
    expand: "Click to expand the full text",
    collapse: "Click to collapse",
    compressedSuffix: " messages compressed",
    viewLog: "View the conversation log",
    thinking: "Reasoning",
    toolCall: "Tool call",
    toolOutput: "Tool output",
    toolRead: "Read",
    toolWrite: "Write",
    toolEdit: "Edit",
    toolRun: "Run command",
    toolSearch: "Search",
    output: "Output",
    noResult: "(no output returned)",
    fragmentBadge: "Part of this turn is compressed",
    turnError: "This turn did not complete",
    cardSlot: "Card",
    turnSlot: "t",
    none: "None",
    noneTurns: "No turns selected",
    countTurns: "{n} turns selected",
    rangeTurns: "{n} selected ({from}…{to})",
    startHere: "Start compressing here",
    compress: "Compress",
    compressArrow: "⤵ Compress",
    cancel: "Cancel",
    apply: "Apply",
    previewTitle: "Compression preview",
    previewMeta: "seq {from}..{to} · {n} entries replaced",
    regenerate: "Regenerate",
    regenerating: "Regenerating…",
    generating: "Generating the summary…",
    applying: "Applying…",
    archiveTitle: "Compressed conversation log",
    archiveItems: "{n} items",
    archiveEmpty: "(no messages to show)",
    archiveContext: "Context",
    archiveButton: "Compressed log",
    errConnection: "connection is unavailable",
    errRead: "read failed",
    errBadArchiveRef: "Cannot parse the archive reference: {ref}",
    errGenerate: "generation failed",
    errApply: "write failed",
    errSelectionChanged: "The selected range changed. Generate a new preview.",
    errRange: "range failed: {message}",
    errSummary: "summary failed: {message}",
    errRequest: "request failed: {message}",
    errNotContiguous: "the selection must be contiguous",
    gapNotice: "{n} missing inside the selection",
    jumpToGap: "Jump to the gap",
    gapNotLoaded: "That slot is not on screen yet — scroll up to load it",
    mapCardMeta: "{n} messages compressed",
    mapTurnMeta: "ordinary turn",
    mapGoalMeta: "goal round (continued automatically)",
    mapSingleCard: "a single card cannot be compressed",
    mapUnloaded: "no preview for this turn",
    quickSelect: "Quick select",
    errInvalidRange: "invalid range",
    errLanguageDir: "cannot read the language folder"
  };
  function createUiText(React) {
    var UI_TEXT = {};
    var uiListeners = /* @__PURE__ */ new Set();
    function uiText(key, values) {
      var text = UI_TEXT[key];
      if (typeof text !== "string" || text.length === 0) text = FALLBACK_UI[key];
      if (typeof text !== "string" || text.length === 0) text = key;
      return fill(text, values);
    }
    function applyUiText(map) {
      if (map === null || typeof map !== "object") return;
      UI_TEXT = map;
      notifyUi();
    }
    function notifyUi() {
      uiListeners.forEach(function(listener) {
        try {
          listener();
        } catch (error) {
        }
      });
    }
    function useUiRevision() {
      var revision = React.useState(0);
      React.useEffect(function() {
        var listener = function() {
          revision[1](function(n) {
            return n + 1;
          });
        };
        uiListeners.add(listener);
        return function() {
          uiListeners.delete(listener);
        };
      }, []);
    }
    return { uiText, applyUiText, notifyUi, useUiRevision };
  }

  // src/client/settings.js
  function installSettingsCard(ctx, tr, { React, h, applyUiText, useUiRevision }) {
    var DEFAULT_LABEL = "en";
    function rpc(endpoint, payload) {
      return new Promise(function(resolve) {
        var connection = ctx.get("connection");
        if (connection === void 0 || connection.rpc === void 0) {
          resolve({ ok: false, error: { message: tr("error.connection") } });
          return;
        }
        connection.rpc.call("/compact-region", endpoint, payload, void 0).then(function(result) {
          resolve(result !== null && typeof result === "object" ? result : { ok: false });
        }).catch(function(error) {
          resolve({ ok: false, error: { message: String(error && error.message || error) } });
        });
      });
    }
    function shape(result) {
      if (result.ok === true && result.value !== null && typeof result.value === "object") return result.value;
      var raw = result.error && result.error.message || tr("error.read");
      var friendly = /sessionid/i.test(raw) ? tr("error.staleHost") : tr("error.host", { message: raw });
      return { dir: "", packs: [], config: null, error: friendly, detail: raw };
    }
    function loadState() {
      return rpc("state", {}).then(function(result) {
        var next = shape(result);
        if (next.ui !== null && typeof next.ui === "object") applyUiText(next.ui);
        return next;
      });
    }
    function saveLanguage(id) {
      return rpc("config/set", { language: id }).then(function(result) {
        if (result.ok !== true || result.value === null || typeof result.value !== "object") return null;
        return result.value;
      });
    }
    function resetLanguage() {
      return rpc("config/reset", {}).then(function(result) {
        if (result.ok !== true || result.value === null || typeof result.value !== "object") return null;
        return result.value;
      });
    }
    var rowStyle = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px" };
    var labelStyle = { fontSize: "13px", lineHeight: "20px", color: "inherit" };
    var buttonStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: "8px",
      minWidth: "128px",
      justifyContent: "space-between",
      fontSize: "13px",
      lineHeight: "20px",
      padding: "5px 10px",
      borderRadius: "8px",
      cursor: "pointer",
      color: "inherit",
      background: "rgba(255,255,255,.06)",
      border: "1px solid rgba(255,255,255,.10)"
    };
    var menuStyle = {
      position: "absolute",
      top: "calc(100% + 6px)",
      right: "0",
      zIndex: 20,
      minWidth: "180px",
      maxHeight: "260px",
      overflowY: "auto",
      padding: "4px",
      borderRadius: "10px",
      background: "#2b2b2b",
      border: "1px solid rgba(255,255,255,.10)",
      boxShadow: "0 12px 32px rgba(0,0,0,.45)"
    };
    var itemStyle = function(active, dim, busy) {
      return {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        width: "100%",
        padding: "7px 10px",
        borderRadius: "7px",
        border: "0",
        cursor: dim || busy ? "default" : "pointer",
        textAlign: "left",
        fontSize: "13px",
        lineHeight: "18px",
        color: dim ? "rgba(255,255,255,.32)" : active ? "#fff" : "rgba(255,255,255,.86)",
        background: dim ? "transparent" : active ? "rgba(255,255,255,.10)" : "transparent"
      };
    };
    var resetStyle = {
      flex: "0 0 auto",
      fontSize: "12px",
      lineHeight: "20px",
      padding: "5px 10px",
      borderRadius: "8px",
      cursor: "pointer",
      color: "var(--dsw-alias-label-secondary, #b9b9b9)",
      background: "transparent",
      border: "1px solid rgba(255,255,255,.10)"
    };
    var hintStyle = {
      margin: "0",
      fontSize: "12px",
      lineHeight: "18px",
      color: "var(--dsw-alias-label-tertiary, #9a9a9a)",
      wordBreak: "break-all"
    };
    var dirStyle = {
      padding: "2px 10px 6px",
      fontSize: "11px",
      lineHeight: "16px",
      color: "rgba(255,255,255,.45)",
      wordBreak: "break-all"
    };
    function SettingsCard() {
      useUiRevision();
      var dataState = React.useState(null);
      var data = dataState[0];
      var setData = dataState[1];
      var openState = React.useState(false);
      var open = openState[0];
      var setOpen = openState[1];
      var busyState = React.useState(false);
      var busy = busyState[0];
      var setBusy = busyState[1];
      var tickState = React.useState(0);
      var tick = tickState[0];
      var reload = tickState[1];
      React.useEffect(function() {
        var alive = true;
        function pull() {
          loadState().then(function(next) {
            if (alive) setData(next);
          });
        }
        pull();
        if (!open) {
          return function() {
            alive = false;
          };
        }
        var timer = window.setInterval(pull, 1e3);
        return function() {
          alive = false;
          window.clearInterval(timer);
        };
      }, [open, tick]);
      function apply(write) {
        if (busy) return;
        setBusy(true);
        write().then(function(saved) {
          setBusy(false);
          if (saved !== null) setData(saved);
          setOpen(false);
        });
      }
      function choose(id) {
        apply(function() {
          return saveLanguage(id);
        });
      }
      function restore() {
        apply(resetLanguage);
      }
      var packs = data !== null && Array.isArray(data.packs) ? data.packs : [];
      var config = data !== null && data.config !== null && typeof data.config === "object" ? data.config : null;
      var value = config !== null && config.value !== null && typeof config.value === "object" ? config.value : null;
      var current = value !== null && typeof value.language === "string" && value.language.length > 0 ? value.language : DEFAULT_LABEL;
      var currentBroken = false;
      var currentLabel = current;
      for (var i = 0; i < packs.length; i += 1) {
        if (packs[i].id !== current) continue;
        if (packs[i].problem !== void 0) currentBroken = true;
        if (typeof packs[i].name === "string" && packs[i].name.length > 0) currentLabel = packs[i].name;
      }
      var body;
      if (data === null) {
        body = [h("div", { key: "wait", style: itemStyle(false) }, tr("card.loading"))];
      } else if (packs.length === 0) {
        body = [
          h("div", { key: "empty", style: itemStyle(false) }, tr("card.empty")),
          data.dir.length > 0 ? h("div", { key: "dir", style: dirStyle }, data.dir) : null
        ];
      } else {
        body = packs.map(function(pack) {
          var broken = pack.problem !== void 0;
          return h("button", {
            key: pack.id,
            type: "button",
            disabled: broken || busy,
            title: broken ? tr("card.unparsable", { reason: String(pack.problem) }) : void 0,
            onClick: broken ? void 0 : function() {
              choose(pack.id);
            },
            style: itemStyle(pack.id === current, broken, busy)
          }, [
            h("span", { key: "name" }, typeof pack.name === "string" && pack.name.length > 0 ? pack.name : pack.id),
            broken ? h("span", { key: "bad", style: { fontSize: "11px", letterSpacing: ".02em" } }, tr("card.unavailable")) : pack.id === current ? h("span", { key: "tick", style: { opacity: 0.85 } }, "✓") : null
          ]);
        });
      }
      var hints = [];
      if (data !== null && typeof data.error === "string") {
        hints.push(h("p", { key: "err", style: hintStyle, title: data.detail }, data.error));
      }
      if (config !== null && typeof config.problem === "string") {
        hints.push(h("p", { key: "cfg", style: hintStyle }, tr("card.configBroken", { reason: config.problem })));
      }
      if (data !== null && packs.length === 0 && typeof data.dir === "string" && data.dir.length > 0) {
        hints.push(h("p", { key: "note", style: hintStyle }, tr("card.emptyHint", { dir: data.dir })));
      }
      if (currentBroken) {
        hints.push(h("p", { key: "brk", style: hintStyle }, tr("card.brokenSelected", { id: current })));
      }
      return h("div", { style: { display: "flex", flexDirection: "column", gap: "8px", padding: "4px 0 2px" } }, [
        h("div", { key: "row", style: rowStyle }, [
          h("span", { key: "label", style: labelStyle }, tr("card.label")),
          h("div", { key: "group", style: { display: "flex", alignItems: "center", gap: "8px" } }, [
            h("div", { key: "picker", style: { position: "relative" } }, [
              h("button", {
                key: "toggle",
                type: "button",
                disabled: busy,
                onClick: function() {
                  setOpen(!open);
                },
                style: buttonStyle
              }, [
                h("span", { key: "value" }, currentLabel),
                h("span", { key: "caret", style: { opacity: 0.55, fontSize: "11px" } }, busy ? "…" : "▾")
              ]),
              open ? h("div", { key: "menu", style: menuStyle }, body) : null
            ]),
            h("button", {
              key: "reset",
              type: "button",
              disabled: busy,
              onClick: restore,
              title: tr("card.resetHint", { label: DEFAULT_LABEL }),
              style: resetStyle
            }, tr("card.reset"))
          ])
        ]),
        hints.length > 0 ? h("div", { key: "hints", style: { display: "flex", flexDirection: "column", gap: "2px" } }, hints) : null
      ]);
    }
    var disposeRegistration = ctx.slots.inject("plugins.bundle.config", function() {
      return ctx.slots.register({ name: "plugins.bundle.config", key: "compact-region" }, SettingsCard);
    });
    ctx.effect(function() {
      return function() {
        try {
          disposeRegistration();
        } catch (error) {
        }
      };
    });
  }

  // src/client/styles.js
  var CARD_SCOPE = ':where([data-chat-flow-kind="compact-region-card"], [data-compact-region-archive]) ';
  var CARD_CSS = [
    CARD_SCOPE + ".cl-card{border:1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22));border-radius:12px;",
    "background:var(--dsw-alias-bg-secondary, rgba(127,127,127,.05));padding:12px 14px;margin:6px 0;",
    "font-family:inherit;color:var(--dsw-alias-label-primary, #ddd);cursor:pointer;transition:border-color .15s}",
    CARD_SCOPE + ".cl-card:hover{border-color:var(--dsw-alias-border-l2, rgba(127,127,127,.42))}",
    CARD_SCOPE + ".cl-card-head{display:flex;align-items:center;gap:6px;font-size:12px;",
    "color:var(--dsw-alias-label-tertiary, #8a8a8a);margin-bottom:8px}",
    CARD_SCOPE + ".cl-card-count{font-weight:600;color:var(--dsw-alias-label-secondary, #aaa)}",
    CARD_SCOPE + ".cl-card-body{font-size:13px;line-height:1.6;word-break:break-word}",
    CARD_SCOPE + ".cl-card-body.cl-clamp{max-height:5.4em;overflow:hidden;position:relative;",
    "-webkit-mask-image:linear-gradient(180deg,#000 55%,transparent);mask-image:linear-gradient(180deg,#000 55%,transparent)}",
    CARD_SCOPE + ".cl-card-actions{display:flex;gap:8px;margin-top:10px}",
    CARD_SCOPE + ".cl-btn{font:inherit;font-size:12px;padding:4px 10px;border-radius:7px;cursor:pointer;",
    "border:1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.3));background:transparent;",
    "color:var(--dsw-alias-label-secondary, #999)}",
    CARD_SCOPE + ".cl-btn:hover{background:rgba(127,127,127,.1)}",
    CARD_SCOPE + ".cl-btn.primary{border-color:transparent;background:var(--dsw-alias-state-business-primary,#4a7dff);color:#fff}",
    CARD_SCOPE + ".cl-btn[disabled]{opacity:.5;cursor:default}",
    CARD_SCOPE + ".cl-md .cl-md-h{font-weight:600;margin:10px 0 6px}",
    CARD_SCOPE + ".cl-md .cl-md-p{margin:6px 0}",
    CARD_SCOPE + ".cl-md :is(.cl-md-ul,.cl-md-ol){margin:6px 0;padding-left:20px}",
    CARD_SCOPE + ".cl-md .cl-md-li{margin:3px 0}",
    CARD_SCOPE + ".cl-md .cl-md-table{border-collapse:collapse;margin:8px 0;font-size:12.5px;display:block;overflow:auto;max-width:100%}",
    CARD_SCOPE + ".cl-md .cl-md-table :is(th,td){border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.28));",
    "padding:5px 9px;text-align:left;vertical-align:top;white-space:nowrap}",
    CARD_SCOPE + ".cl-md .cl-md-table th{background:rgba(127,127,127,.10);font-weight:600}",
    CARD_SCOPE + ".cl-md .cl-md-fig{margin:10px 0;display:flex;flex-direction:column;gap:4px;align-items:flex-start}",
    CARD_SCOPE + ".cl-md .cl-md-img{max-width:100%;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));cursor:zoom-in}",
    CARD_SCOPE + ".cl-md .cl-md-fig figcaption{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}",
    // The card renders its own markdown, so code/pre never reach DSH's
    // .markdown rule and take the UA's monospace, which zh-CN maps to NSimSun.
    CARD_SCOPE + ".cl-md code{background:rgba(127,127,127,.18);border-radius:4px;padding:1px 5px;font-size:12px;",
    'font-family:var(--ds-font-family-code, "SF Mono", "JetBrains Mono", "Fira Code", Consolas, "Liberation Mono", Menlo, monospace)}',
    CARD_SCOPE + ".cl-md .cl-md-pre{background:rgba(0,0,0,.25);border-radius:8px;padding:10px 12px;overflow:auto;margin:8px 0;",
    'font-family:var(--ds-font-family-code, "SF Mono", "JetBrains Mono", "Fira Code", Consolas, "Liberation Mono", Menlo, monospace)}',
    CARD_SCOPE + ".cl-md strong{font-weight:600}",
    CARD_SCOPE + ".cl-hint{font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}",
    CARD_SCOPE + ".cl-err{color:var(--dsw-alias-state-error-primary,#d33);font-size:12px;margin-top:6px;white-space:pre-wrap}",
    ".crx[data-compact-region-archive]{display:flex;flex-direction:column;gap:2px;padding-bottom:32px}",
    ".crx-head{padding:10px 2px 6px;font-size:11.5px;line-height:18px;",
    "color:var(--dsw-alias-label-tertiary,#8a8a8a)}",
    ".crx-head b{font-weight:600;color:var(--dsw-alias-label-secondary,#b8b8b8)}",
    ".crx-img{margin:8px 0;display:flex;flex-direction:column;gap:4px;align-items:flex-start}",
    ".crx-img img{display:block;max-width:100%;height:160px;object-fit:contain;border-radius:8px;",
    "border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));background:rgba(127,127,127,.06);cursor:zoom-in}",
    ".crx-img-cap{font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}",
    ".crx-img-fail{margin:8px 0;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}",
    ".crx-user{display:flex;flex-direction:column;align-items:flex-end;gap:6px;padding:8px 0}",
    ".crx-bubble{max-width:88%;padding:10px 16px;border-radius:20px;font-size:14px;line-height:22px;",
    "color:var(--dsw-alias-label-primary,#f9fafb);background:var(--dsw-specific-bubble,#2c2c2e);white-space:pre-wrap;word-break:break-word}",
    ".crx-ai{padding:8px 0;font-size:14px;line-height:24px;color:var(--dsw-alias-label-primary,#f9fafb);word-break:break-word}",
    // 思考正文压低一档：它不该和正式回答抢注意力。
    ".crx-think{font-size:13px;line-height:22px;color:var(--dsw-alias-label-secondary,#adb2b8)}",
    ".crx-pre{margin:6px 0;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.22);",
    'white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.6;font-family:var(--ds-font-family-code, "SF Mono", "JetBrains Mono", "Fira Code", Consolas, "Liberation Mono", Menlo, monospace);max-height:320px;overflow:auto}',
    ".crx-dc{margin:2px 0}",
    ".crx-dc-head{display:flex;align-items:center;gap:6px;width:100%;padding:2px 0;border:0;border-radius:6px;",
    "background:transparent;font-family:inherit;font-size:13px;line-height:24px;color:var(--dsw-alias-label-secondary,#adb2b8);cursor:pointer;text-align:left}",
    ".crx-dc-head:hover{background:rgba(127,127,127,.10)}",
    ".crx-dc-title{color:var(--dsw-alias-label-secondary,#adb2b8)}",
    ".crx-dc-link{text-decoration:underline;text-underline-offset:2px;cursor:pointer}",
    ".crx-dc-link:hover{color:var(--dsw-alias-label-primary,#f9fafb)}",
    ".crx-dc-link:focus-visible{outline:1.5px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#2f6bff));outline-offset:2px;border-radius:3px}",
    ".crx-dc-sep{opacity:.4}",
    ".crx-dc-name{font-size:13px;color:var(--dsw-alias-label-secondary,#adb2b8);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".crx-dc-chev{display:inline-flex;width:14px;height:14px;flex:none;opacity:.75;transform:rotate(-90deg);transition:transform .15s}",
    ".crx-dc[data-open] .crx-dc-chev{transform:rotate(0)}",
    ".crx-dc-body{padding:2px 0 8px 20px}",
    ".crx-dc-cap{margin:0 0 3px;font-size:11px;color:var(--dsw-alias-label-tertiary,#828282)}",
    ".crx-fail{margin:4px 0;padding:6px 8px;border-radius:6px;font-size:11.5px;line-height:18px;",
    "color:var(--dsw-alias-state-error-primary,#f07070);background:color-mix(in srgb, var(--dsw-alias-state-error-primary,#f07070) 10%, transparent)}",
    ".crx-fail-cap{font-weight:600;margin-bottom:2px}",
    ".crx-note{margin:2px 0;font-size:11.5px;line-height:20px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}",
    ".crx-note>summary{cursor:pointer;list-style:none;opacity:.85}",
    ".crx-note>summary::-webkit-details-marker{display:none}",
    '.crx-note>summary::before{content:"▸ ";opacity:.7}',
    '.crx-note[open]>summary::before{content:"▾ "}',
    ".crx-note-body{margin:4px 0 6px;padding:6px 8px;border-left:2px solid rgba(127,127,127,.25);",
    "white-space:pre-wrap;word-break:break-word;font-size:11px;line-height:1.5;max-height:240px;overflow:auto;opacity:.85}"
  ].join("");
  var SELECT_STYLE = [
    // 标牌和选框一样活在"内容坐标"里：跟着内容滚、跟着容器滚，不碰视口坐标。
    // 用 position:fixed 就得自己把布局视口换算成可视视口，手机上一缩放就错位。
    "[data-cr-mark-host]{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;overflow:visible;z-index:6}",
    "[data-cr-box-host]{position:absolute;left:0;top:0;width:100%;height:0;pointer-events:none;overflow:visible;z-index:5}",
    "[data-cr-hit]{position:absolute;pointer-events:none;border-radius:6px;background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.02));z-index:5}",
    "[data-cr-hit][data-on]{background:rgba(59,130,246,.10);box-shadow:inset 0 0 0 1px rgba(59,130,246,.9)}",
    "[data-cr-hit][data-gap]{box-shadow:inset 0 0 0 2px var(--dsw-alias-state-error-primary,#f04040);background:rgba(240,64,64,.12)}",
    '[data-cr-mark]{position:absolute;pointer-events:none;font-size:11px;line-height:16px;font-family:var(--ds-font-family-code, "SF Mono", "JetBrains Mono", "Fira Code", Consolas, "Liberation Mono", Menlo, monospace);color:var(--dsw-alias-label-primary,#cfe0ff);',
    "background:var(--dsw-alias-bg-base,#18181c);padding:1px 5px;border-radius:4px;border:1px solid var(--dsw-alias-border-l2,rgba(120,170,255,.35))}",
    "[data-compact-region-panel][data-dragging]{cursor:grabbing}",
    "[data-compact-region-panel][data-dragging] *{cursor:grabbing!important;user-select:none}",
    // 顶部那行文字是拖动手柄；按钮和地图保留自己的光标。
    "[data-compact-region-panel] [data-cr-row]{cursor:grab}",
    "[data-compact-region-panel] [data-cr-row] button{cursor:pointer}",
    "[data-compact-region-panel]{position:fixed;z-index:41;visibility:hidden;display:flex;flex-direction:column;gap:8px;align-items:stretch;box-sizing:border-box;overflow:auto;",
    "padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-base,#141418);border:1px solid var(--dsw-alias-border-l2,rgba(120,170,255,.55));box-shadow:0 10px 30px rgba(0,0,0,.28);",
    'color:var(--dsw-alias-label-primary,#dfe7f5);font-size:12px;line-height:18px;font-family:var(--dsw-font-family, "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif);pointer-events:auto}',
    "[data-compact-region-panel] [data-cr-row]{display:flex;flex-wrap:wrap;gap:8px;align-items:center;min-width:0}",
    "[data-compact-region-panel] [data-cr-text]{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    "[data-compact-region-panel] [data-cr-actions]{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto}",
    "[data-compact-region-panel][data-side] [data-cr-row]{flex-direction:column;align-items:stretch;gap:6px}",
    "[data-compact-region-panel] button{font-family:inherit;font-size:12px;line-height:18px;padding:4px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.2));",
    "background:transparent;color:var(--dsw-alias-label-primary,#dfe7f5);cursor:pointer}",
    "[data-compact-region-panel] button[data-primary]{background:var(--dsw-alias-state-business-primary,#2f6bff);border-color:var(--dsw-alias-state-business-primary,#2f6bff);color:#fff}",
    "[data-compact-region-panel] button:disabled{opacity:.5;cursor:default}",
    // Side layout: parked in the empty gutter so it covers nothing at all.
    "[data-compact-region-panel][data-side]{width:190px;gap:6px}",
    "[data-compact-region-map]{flex:0 0 auto}",
    "[data-compact-region-panel][data-side] [data-cr-count]{font-weight:600}",
    "[data-compact-region-panel][data-side] [data-cr-range]{color:var(--dsw-alias-label-tertiary,#9fb4d8);font-size:11px}",
    "[data-compact-region-panel][data-side] [data-cr-actions]{display:flex;gap:6px}",
    "[data-compact-region-panel][data-side] [data-cr-actions] button{flex:1}",
    "[data-compact-region-note]{color:var(--dsw-alias-state-error-primary,#f0a040);flex:0 1 auto;min-width:0;white-space:pre-wrap;overflow-wrap:anywhere}",
    // 快速选择：收在面板底部的一行，点开后整块面板变宽以容纳格子图。
    "[data-compact-region-map]{flex:0 0 auto;display:flex;flex-direction:column;gap:6px}",
    "[data-compact-region-map] [data-map-toggle]{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;",
    "color:var(--dsw-alias-label-secondary,#9fb4d8);font-size:11px;line-height:16px;user-select:none}",
    "[data-compact-region-map] [data-map-body]{display:none;position:relative}",
    "[data-compact-region-map][data-open] [data-map-body]{display:block}",
    // 四周留 4px：拖选的活动端要在格子外面套一圈，不留空隙会被 overflow:hidden 削掉。
    "[data-compact-region-map] [data-map-view]{overflow:hidden;padding:4px 12px 4px 4px;box-sizing:border-box;touch-action:none}",
    "[data-compact-region-map] [data-map-grid]{display:grid;justify-content:space-between;row-gap:12px;will-change:transform}",
    "[data-compact-region-map] [data-map-tile]{width:28px;height:28px;box-sizing:border-box;border-radius:5px;",
    // 边框用固定不透明色，不跟随 --dsw-alias-border-l2（那是给分隔线用的，浅色下太淡）。
    "border:1px solid rgba(15,17,21,.34);background-color:transparent;background-repeat:no-repeat;cursor:default;",
    "background-image:linear-gradient(currentColor,currentColor),linear-gradient(currentColor,currentColor),linear-gradient(currentColor,currentColor);",
    "background-size:17px 2px,9px 2px,13px 2px;background-position:5px 5px,5px 12px,5px 19px}",
    '[data-compact-region-map] [data-map-tile][data-kind="turn"]{color:var(--dsw-alias-label-tertiary,#7d8798)}',
    "[data-ds-dark-theme] [data-compact-region-map] [data-map-tile]{border-color:rgba(255,255,255,.38)}",
    // 卡片用"实心块"区别于轮次的空心块。浅色主题下不取纯黑（太扎眼），用中性深灰；
    // 深色主题另有一条规则把它写成白卡。
    '[data-compact-region-map] [data-map-tile][data-kind="card"]{background-color:#3f4650;border-color:#3f4650;color:#fff}',
    // 深色主题下写死成白卡：这一版一直是这样，别让 token 读不到时变成黑卡沉进背景。
    '[data-ds-dark-theme] [data-compact-region-map] [data-map-tile][data-kind="card"]{background-color:#fff;border-color:#fff;color:#151517}',
    "[data-compact-region-map] [data-map-tile][data-fragment]{opacity:.55}",
    // 拖选时"会动的那一端"再套一圈：内层留一道底色缝隙，外层用强调色，
    // 这样才看得出范围正在跟着指针变，而起点是钉住的。
    "[data-compact-region-map] [data-map-tile][data-head]{box-shadow:0 0 0 2px var(--dsw-alias-bg-base,#fff),0 0 0 3.5px var(--dsw-alias-state-business-primary,#2f6bff)}",
    "[data-ds-dark-theme] [data-compact-region-map] [data-map-tile][data-head]{box-shadow:0 0 0 2px var(--dsw-alias-bg-base,#151517),0 0 0 3.5px var(--dsw-alias-state-business-primary,#2f6bff)}",
    "[data-compact-region-map] [data-map-tile][data-on]{border-color:var(--dsw-alias-state-business-primary,#2f6bff);background-color:rgba(59,130,246,.24)}",
    '[data-compact-region-map] [data-map-tile][data-on][data-kind="card"]{background-color:var(--dsw-alias-state-business-primary,#2f6bff);border-color:var(--dsw-alias-state-business-primary,#2f6bff);color:#fff}',
    "[data-compact-region-map] [data-map-tile][data-warn]{border-color:var(--dsw-alias-state-error-primary,#f04040);background-color:rgba(240,64,64,.24);background-image:none}",
    // 只圈了一张卡片时也是"不可用"，但上面那条实心卡规则权重更高，会把它的红底换成蓝底、
    // 同时把条纹清掉，结果是一块纯蓝。这里用同样的权重补回来，并让条纹照常显示。
    '[data-compact-region-map] [data-map-tile][data-kind="card"][data-warn]{background-color:rgba(240,64,64,.28);border-color:var(--dsw-alias-state-error-primary,#f04040);color:var(--dsw-alias-state-error-primary,#f04040);',
    "background-image:linear-gradient(currentColor,currentColor),linear-gradient(currentColor,currentColor),linear-gradient(currentColor,currentColor)}",
    '[data-ds-dark-theme] [data-compact-region-map] [data-map-tile][data-kind="card"][data-warn]{background-color:rgba(240,64,64,.30);border-color:var(--dsw-alias-state-error-primary,#f04040);color:var(--dsw-alias-state-error-primary,#f04040)}',
    "[data-compact-region-map] [data-map-bar]{position:absolute;right:0;top:0;width:9px;border-radius:4px;background:rgba(255,255,255,.1);display:none}",
    "[data-compact-region-map][data-scrollable] [data-map-bar]{display:block}",
    "[data-compact-region-map] [data-map-thumb]{position:absolute;left:0;width:9px;border-radius:4px;background:var(--dsw-alias-label-tertiary,#7d8798);cursor:grab;touch-action:none}",
    "[data-compact-region-tip]{position:fixed;z-index:42;max-width:220px;padding:6px 8px;border-radius:8px;white-space:pre-line;",
    "background:var(--dsw-alias-bg-base,#151517);border:1px solid var(--dsw-alias-border-l1,rgba(255,255,255,.14));",
    "color:var(--dsw-alias-label-primary,#e8eefb);font-size:11px;line-height:16px;pointer-events:none}",
    // The direct parent is the positioned Conversation body, not the page.
    "[data-conversation-content]>[data-compact-region-dialog]{position:absolute;inset:0;z-index:43;display:grid;place-items:center;box-sizing:border-box;",
    "padding:clamp(6px,3%,20px);overflow:auto;background:color-mix(in srgb,var(--dsw-alias-bg-base,#17181c) 78%,transparent)}",
    "[data-compact-region-dialog] [data-crd-surface]{box-sizing:border-box;width:min(760px,100%);max-height:100%;min-width:0;min-height:0;",
    "display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#141418);color:var(--dsw-alias-label-primary,#dfe7f5);",
    "border:1px solid var(--dsw-alias-border-l2,rgba(120,170,255,.55));border-radius:12px;box-shadow:0 14px 40px rgba(0,0,0,.35);overflow:auto}",
    "[data-compact-region-dialog] [data-crd-head]{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;padding:12px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.15))}",
    "[data-compact-region-dialog] [data-crd-title]{font-size:15px;line-height:20px;font-weight:600}",
    "[data-compact-region-dialog] [data-crd-meta]{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#9399a5);overflow-wrap:anywhere}",
    "[data-compact-region-dialog] [data-crd-body]{min-height:0;display:flex;flex:1 1 auto;flex-direction:column;gap:6px;padding:10px 12px;overflow:auto}",
    "[data-compact-region-dialog] [data-crd-text]{display:block;width:100%;height:clamp(108px,38dvh,380px);min-height:64px;flex:1 1 auto;box-sizing:border-box;resize:vertical;",
    "background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));color:var(--dsw-alias-label-primary,#e8eefb);border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));",
    'border-radius:8px;padding:8px 10px;font-size:13px;line-height:1.5;font-family:var(--ds-font-family-code, "SF Mono", "JetBrains Mono", "Fira Code", Consolas, "Liberation Mono", Menlo, monospace)}',
    "[data-compact-region-dialog] [data-crd-note]{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#a8aeb8);white-space:pre-wrap;overflow-wrap:anywhere}",
    "[data-compact-region-dialog] [data-crd-note]:empty{display:none}",
    "[data-compact-region-dialog] [data-crd-note][data-crd-error]{color:var(--dsw-alias-state-error-primary,#f0605e)}",
    "[data-compact-region-dialog] [data-crd-actions]{display:flex;flex:none;flex-wrap:wrap;justify-content:flex-end;gap:6px;padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.15))}",
    "[data-compact-region-dialog] button{font:inherit;font-size:12px;line-height:18px;padding:5px 12px;max-width:100%;overflow-wrap:anywhere;border-radius:6px;",
    "border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));background:transparent;color:inherit;cursor:pointer}",
    "[data-compact-region-dialog] button:not([data-primary]):hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}",
    "[data-compact-region-dialog] button[data-primary]{background:var(--dsw-alias-state-business-primary,#2f6bff);border-color:var(--dsw-alias-state-business-primary,#2f6bff);color:var(--dsw-alias-label-inverse,#fff)}",
    "[data-compact-region-dialog] :is(button,textarea):focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#2f6bff));outline-offset:1px}",
    "[data-compact-region-dialog] button:disabled{opacity:.5;cursor:default}"
  ].join("");

  // src/client/selection/panel.js
  var MARGIN = 8;
  var MAX_WIDTH = 480;
  function createSelectionPanel({ state, uiText, selectedKeys, gapOf, getView, getPanel, getPanelRow, refreshMap }) {
    let panelDrag = null;
    function visibleBounds(owner) {
      const rect = owner?.root.getBoundingClientRect();
      if (!rect) return null;
      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportRight = Math.min(window.innerWidth, viewportLeft + (viewport?.width || window.innerWidth));
      const viewportBottom = Math.min(window.innerHeight, viewportTop + (viewport?.height || window.innerHeight));
      const left = Math.max(rect.left, viewportLeft) + MARGIN;
      const top = Math.max(rect.top, viewportTop) + MARGIN;
      const right = Math.min(rect.right, viewportRight) - MARGIN;
      const bottom = Math.min(rect.bottom, viewportBottom) - MARGIN;
      return right > left && bottom > top ? { left, top, right, bottom } : null;
    }
    function composerTop(scroller, bounds) {
      if (!scroller) return bounds.bottom;
      const seat = scroller.querySelector("[data-composer-seat]")?.getBoundingClientRect();
      if (seat && seat.height > 0) return seat.top;
      const cssHeight = parseFloat(window.getComputedStyle(scroller).getPropertyValue("--dsh-composer-height"));
      return bounds.bottom - (Number.isFinite(cssHeight) && cssHeight > 0 ? cssHeight : 88);
    }
    function applyPanelPos(pos, bounds = visibleBounds(getView())) {
      const panel = getPanel();
      if (!panel || !bounds) return;
      const width = Math.min(pos.width, bounds.right - bounds.left);
      panel.style.width = `${width}px`;
      panel.style.maxHeight = `${bounds.bottom - bounds.top}px`;
      const height = Math.min(panel.offsetHeight, bounds.bottom - bounds.top);
      const top = Math.round(Math.min(bounds.bottom - height, Math.max(bounds.top, pos.top)));
      const left = Math.round(Math.min(bounds.right - width, Math.max(bounds.left, pos.left)));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
      panel.style.maxHeight = `${Math.max(0, bounds.bottom - top)}px`;
    }
    function placePanel() {
      const panel = getPanel();
      if (!panel) return;
      const owner = getView();
      const bounds = visibleBounds(owner);
      panel.style.visibility = bounds ? "visible" : "hidden";
      if (!bounds) return;
      if (state.panelPos != null) {
        applyPanelPos(state.panelPos, bounds);
        refreshMap();
        return;
      }
      const scroller = owner.scroller;
      const rect = scroller?.getBoundingClientRect();
      const embedded = !!owner.root.closest("[data-sidebar-chat]");
      const first = !rect || rect.width <= 200 ? chatRows(chatFlow(owner))[0] : null;
      const transcriptEdge = first?.getBoundingClientRect().right ?? rect?.right ?? bounds.right;
      if (!embedded && bounds.right - transcriptEdge >= 198 && transcriptEdge >= bounds.left) {
        panel.setAttribute("data-side", "");
        applyPanelPos({ left: transcriptEdge + MARGIN, top: bounds.top + 16, width: 190 }, bounds);
      } else {
        panel.removeAttribute("data-side");
        const width = Math.min(MAX_WIDTH, bounds.right - bounds.left);
        const aboveComposer = Math.min(bounds.bottom, composerTop(scroller, bounds) - MARGIN);
        const floor = aboveComposer - bounds.top >= 82 ? aboveComposer : bounds.bottom;
        panel.style.width = `${width}px`;
        panel.style.maxHeight = `${floor - bounds.top}px`;
        panel.style.left = `${Math.round(bounds.left + (bounds.right - bounds.left - width) / 2)}px`;
        panel.style.right = "auto";
        panel.style.top = "auto";
        panel.style.bottom = `${Math.round(window.innerHeight - floor)}px`;
      }
      refreshMap();
    }
    function renderPanel() {
      const panel = getPanel();
      const row = getPanelRow();
      if (!panel || !row) return;
      const phase = state.phase ?? "selecting";
      const picked = selectedKeys();
      const gap = gapOf();
      const side = panel.hasAttribute("data-side");
      const first = picked[0]?.label;
      const last = picked.at(-1)?.label;
      const estimate = state.tokens ? ` · ${state.tokens}` : "";
      const details = phase === "selecting" ? (!picked.length ? uiText("noneTurns") : uiText("rangeTurns", { n: picked.length, from: first, to: last })) + estimate : phase === "loading" ? uiText("loadingTurns") : phase === "generating" ? uiText("generating") : "";
      const sideDetails = phase === "selecting" && side ? [uiText("countTurns", { n: picked.length }), (first === void 0 ? uiText("none") : `${first}…${last}`) + estimate] : null;
      const note = phase === "loading" || phase === "generating" || phase === "preview" ? "" : state.note || "";
      const primary = phase === "load-error" ? ["retry-load", uiText("retryLoad")] : phase !== "selecting" ? null : gap ? ["jump", uiText("jumpToGap")] : ["go", uiText("compress")];
      const cancel = phase !== "preview" && phase !== "applied" ? uiText("cancel") : null;
      const signature = JSON.stringify([phase, details, sideDetails, note, primary, cancel]);
      if (panel.getAttribute("data-sig") === signature) return;
      panel.setAttribute("data-sig", signature);
      panel.setAttribute("data-cr-phase", phase);
      const doc = panel.ownerDocument;
      function part(tag, attr, value) {
        const node = doc.createElement(tag);
        node.setAttribute(attr, "");
        if (value !== void 0) node.textContent = value;
        return node;
      }
      function button(action, label, isPrimary, node = doc.createElement("button")) {
        node.type = "button";
        node.setAttribute("data-act", action);
        node.toggleAttribute("data-primary", isPrimary);
        node.textContent = label;
        return node;
      }
      const children = [];
      if (sideDetails) {
        children.push(part("div", "data-cr-count", sideDetails[0]), part("div", "data-cr-range", sideDetails[1]));
      } else if (details) {
        const status = part("span", "data-cr-text", details);
        if (phase !== "selecting") status.setAttribute("role", "status");
        children.push(status);
      }
      if (note) {
        const status = part("span", "data-compact-region-note", note);
        status.setAttribute("role", "status");
        children.push(status);
      }
      let actions = row.querySelector(":scope > [data-cr-actions]");
      const focusWasHere = actions?.contains(doc.activeElement);
      for (const child of [...row.children]) if (child !== actions) child.remove();
      for (const child of children) row.insertBefore(child, actions);
      if (primary || cancel) {
        if (!actions) {
          actions = part("div", "data-cr-actions");
          row.appendChild(actions);
        }
        const specs = [primary && [primary[0], primary[1], true], cancel && ["cancel", cancel, false]].filter(Boolean);
        const old = new Map(Array.from(actions.children, (node) => [node.getAttribute("data-act"), node]));
        for (const [action, node] of old) if (!specs.some((spec) => spec[0] === action)) node.remove();
        for (const [index, [action, label, isPrimary]] of specs.entries()) {
          const node = button(action, label, isPrimary, old.get(action));
          if (actions.children[index] !== node) actions.insertBefore(node, actions.children[index] ?? null);
        }
        if (focusWasHere && !actions.contains(doc.activeElement)) actions.querySelector("button")?.focus({ preventScroll: true });
      } else {
        actions?.remove();
      }
      if (state.panelPos != null) applyPanelPos(state.panelPos);
    }
    function onPanelDown(event) {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      if (event.target?.closest?.("button, input, [data-map-tile], [data-map-bar], [data-map-toggle]")) return;
      const panel = getPanel();
      const box = panel.getBoundingClientRect();
      panelDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: box.left, top: box.top, width: box.width, moved: false };
      try {
        panel.setPointerCapture(event.pointerId);
      } catch (error) {
      }
    }
    function onPanelMove(event) {
      if (panelDrag === null || panelDrag.id !== event.pointerId) return;
      const panel = getPanel();
      const dx = event.clientX - panelDrag.x;
      const dy = event.clientY - panelDrag.y;
      if (!panelDrag.moved) {
        if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
        panelDrag.moved = true;
        panel.setAttribute("data-dragging", "");
      }
      event.preventDefault();
      state.panelPos = { left: panelDrag.left + dx, top: panelDrag.top + dy, width: panelDrag.width };
      applyPanelPos(state.panelPos);
    }
    function onPanelUp(event) {
      if (panelDrag === null || panelDrag.id !== event.pointerId) return;
      const panel = getPanel();
      const moved = panelDrag.moved;
      panelDrag = null;
      panel.removeAttribute("data-dragging");
      if (moved && state.panelPos != null) {
        state.panelPos = {
          left: parseFloat(panel.style.left) || 0,
          top: parseFloat(panel.style.top) || 0,
          width: state.panelPos.width
        };
      }
    }
    return { placePanel, renderPanel, onPanelDown, onPanelMove, onPanelUp, resetDrag: () => {
      panelDrag = null;
    } };
  }

  // src/client/selection/overlay.js
  function canReuseDraw(last, next, rowsDirty) {
    return !rowsDirty && last === next;
  }
  function createSelectionOverlay({ state, uiText, getView, schedule, renderPanel, afterDraw }) {
    var boxHost = null;
    var markHost = null;
    var boxHostScroller = null;
    var boxHostRestore = "";
    var rowsCache = null;
    var rowsDirty = true;
    var lastDrawSig = "";
    var lastFlow = null;
    var resizeTargets = /* @__PURE__ */ new Set();
    var resize = typeof ResizeObserver === "function" ? new ResizeObserver(function() {
      lastDrawSig = "";
      schedule();
    }) : null;
    function ensureBoxHost(scroller) {
      if (boxHost !== null && boxHost.parentElement === scroller && markHost !== null && markHost.parentElement === scroller) return boxHost;
      if (boxHost !== null) {
        try {
          boxHost.remove();
        } catch (error) {
        }
      }
      if (markHost !== null) {
        try {
          markHost.remove();
        } catch (error) {
        }
      }
      if (window.getComputedStyle(scroller).position === "static") {
        boxHostRestore = scroller.style.position;
        scroller.style.position = "relative";
        boxHostScroller = scroller;
      }
      boxHost = document.createElement("div");
      boxHost.setAttribute("data-cr-box-host", "");
      boxHost.style.cssText = "position:absolute;left:0;top:0;width:100%;height:0;pointer-events:none;overflow:visible;z-index:5";
      scroller.appendChild(boxHost);
      markHost = document.createElement("div");
      markHost.setAttribute("data-cr-mark-host", "");
      scroller.appendChild(markHost);
      return boxHost;
    }
    function draw() {
      if (!state.active) return;
      var view = getView();
      var flow = chatFlow(view);
      if (flow === null) return;
      var scroller = view.scroller;
      var host = ensureBoxHost(scroller);
      var srect = scroller.getBoundingClientRect();
      var contentTop = scroller.scrollTop - srect.top;
      var contentLeft = scroller.scrollLeft - srect.left;
      var bandTop = Math.round(scroller.scrollTop);
      var bandBottom = Math.round(scroller.scrollTop + scroller.clientHeight);
      var bandLeft = Math.round(contentLeft);
      var bandRight = Math.round(contentLeft + scroller.clientWidth);
      var clipTop = Math.max(0, Math.round(srect.top));
      var clipBottom = Math.round(srect.bottom);
      var selKeys = [];
      for (var sk in state.selected) if (state.selected[sk] === true) selKeys.push(sk);
      selKeys.sort();
      var drawSig = selKeys.join(",") + "|" + (state.gapKey ?? "") + "|" + scroller.scrollTop + "|" + scroller.scrollLeft + "|" + scroller.clientWidth + "|" + scroller.clientHeight + "|" + Math.round(srect.left) + ":" + Math.round(srect.top) + ":" + Math.round(srect.right) + ":" + Math.round(srect.bottom);
      var dirty = rowsDirty || rowsCache === null || flow !== lastFlow;
      if (canReuseDraw(lastDrawSig, drawSig, dirty)) {
        renderPanel();
        return;
      }
      lastDrawSig = drawSig;
      if (dirty) {
        rowsCache = chatRows(flow);
        rowsDirty = false;
        lastFlow = flow;
        if (resize) {
          const composer = scroller.querySelector("[data-composer-seat]");
          const targets = /* @__PURE__ */ new Set([scroller, ...rowsCache]);
          if (composer) targets.add(composer);
          for (const target of resizeTargets) if (!targets.has(target)) resize.unobserve(target);
          for (const target of targets) if (!resizeTargets.has(target)) resize.observe(target);
          resizeTargets = targets;
        }
      }
      var rows = rowsCache;
      var groups = {};
      var order = [];
      var pending = [];
      var lastKey = null;
      var mergeInto = function(key3, rect2) {
        var g = groups[key3];
        if (g === void 0) {
          groups[key3] = { top: rect2.top, bottom: rect2.bottom, left: rect2.left, right: rect2.right };
          order.push(key3);
          return;
        }
        if (rect2.top < g.top) g.top = rect2.top;
        if (rect2.bottom > g.bottom) g.bottom = rect2.bottom;
        if (rect2.left < g.left) g.left = rect2.left;
        if (rect2.right > g.right) g.right = rect2.right;
      };
      var visibleRect = function(rect2) {
        return rect2.height >= 8 && rect2.bottom >= clipTop + 2 && rect2.top <= clipBottom - 2;
      };
      for (var i = 0; i < rows.length; i += 1) {
        var row = rows[i];
        var key = rowKey(row);
        if (key === null) {
          if (String(row.innerText || "").trim().length === 0) continue;
          var loose = row.getBoundingClientRect();
          if (visibleRect(loose)) pending.push(loose);
          continue;
        }
        if (state.selectable[key] !== true) continue;
        var rect = row.getBoundingClientRect();
        if (!visibleRect(rect)) continue;
        for (var p = 0; p < pending.length; p += 1) mergeInto(key, pending[p]);
        pending = [];
        mergeInto(key, rect);
        lastKey = key;
      }
      if (lastKey !== null) {
        for (var q = 0; q < pending.length; q += 1) mergeInto(lastKey, pending[q]);
      }
      var ranked = order.slice().sort(function(a, b) {
        return groups[a].top - groups[b].top;
      });
      var limits = {};
      for (var n = 0; n < ranked.length; n += 1) {
        limits[ranked[n]] = {
          above: n > 0 ? groups[ranked[n - 1]].bottom + 3 : null,
          below: n < ranked.length - 1 ? groups[ranked[n + 1]].top - 3 : null
        };
      }
      var boxes = "";
      var marks = "";
      for (var k = 0; k < order.length; k += 1) {
        var key2 = order[k];
        var box = groups[key2];
        var limit = limits[key2];
        if (limit !== void 0) {
          if (limit.below !== null && limit.below > box.top && box.bottom > limit.below) box.bottom = limit.below;
          if (limit.above !== null && limit.above < box.bottom && box.top < limit.above) box.top = limit.above;
        }
        if (box.bottom - box.top < 6) continue;
        var on = state.selected[key2] === true;
        var pad = 6;
        boxes += "<div data-cr-hit" + (on ? " data-on" : "") + (key2 === state.gapKey ? " data-gap" : "") + ' data-key="' + key2 + '" style="left:' + Math.round(box.left + contentLeft - pad) + "px;top:" + Math.round(box.top + contentTop) + "px;width:" + Math.round(box.right - box.left + pad * 2) + "px;height:" + Math.round(box.bottom - box.top) + 'px"></div>';
        var label = key2.slice(0, 1) === "c" ? uiText("cardSlot") : uiText("turnSlot");
        var markTop = Math.min(Math.max(Math.round(box.top + contentTop) + 4, bandTop + 4), bandBottom - 24);
        var markLeft = Math.min(Math.max(Math.round(box.left + contentLeft) + 8, bandLeft + 4), bandRight - 64);
        marks += '<div data-cr-mark style="left:' + markLeft + "px;top:" + markTop + 'px">' + (on ? "☑" : "☐") + " " + label + key2.slice(2) + "</div>";
      }
      host.innerHTML = boxes;
      if (markHost !== null) markHost.innerHTML = marks;
      afterDraw();
    }
    function dispose() {
      resize?.disconnect();
      resizeTargets.clear();
      try {
        if (boxHost !== null) boxHost.remove();
      } catch (error) {
      }
      try {
        if (markHost !== null) markHost.remove();
      } catch (error) {
      }
      if (boxHostScroller !== null) {
        try {
          boxHostScroller.style.position = boxHostRestore;
        } catch (error) {
        }
      }
      boxHost = null;
      markHost = null;
      boxHostScroller = null;
      boxHostRestore = "";
      rowsCache = null;
      rowsDirty = true;
      lastFlow = null;
      lastDrawSig = "";
    }
    return {
      draw,
      dispose,
      markRowsDirty: () => {
        rowsDirty = true;
      },
      invalidateDraw: () => {
        lastDrawSig = "";
      }
    };
  }

  // src/client/selection/preview-dialog.js
  var nextPreviewTitle = 0;
  function createPreviewDialog({ uiText }) {
    let mounted = null;
    const editorPositions = /* @__PURE__ */ new WeakMap();
    function remember(ui) {
      if (ui.textarea.isConnected !== true) return;
      const editor = ui.textarea;
      editorPositions.set(ui.record, {
        revision: ui.revision,
        start: editor.selectionStart,
        end: editor.selectionEnd,
        direction: editor.selectionDirection,
        top: editor.scrollTop,
        left: editor.scrollLeft
      });
    }
    function detach() {
      const previous = mounted;
      mounted = null;
      if (previous) {
        remember(previous);
        previous.node.remove();
      }
    }
    function mount(root, view, record) {
      const node = root.ownerDocument.createElement("div");
      node.setAttribute("data-compact-region-dialog", "");
      node.innerHTML = '<section data-crd-surface role="dialog"><header data-crd-head><div data-crd-title></div><div data-crd-meta></div></header><div data-crd-body><textarea data-crd-text spellcheck="false"></textarea><div data-crd-note role="status" aria-live="polite"></div></div><div data-crd-actions><button type="button" data-crd-act="retry"></button><button type="button" data-crd-act="cancel"></button><button type="button" data-crd-act="apply" data-primary></button></div></section>';
      const find = (selector) => node.querySelector(selector);
      const ui = {
        root,
        view,
        record,
        node,
        surface: find("[data-crd-surface]"),
        title: find("[data-crd-title]"),
        meta: find("[data-crd-meta]"),
        textarea: find("[data-crd-text]"),
        note: find("[data-crd-note]"),
        retry: find('[data-crd-act="retry"]'),
        cancel: find('[data-crd-act="cancel"]'),
        apply: find('[data-crd-act="apply"]')
      };
      ui.title.id = `compact-region-preview-title-${++nextPreviewTitle}`;
      ui.meta.id = `${ui.title.id}-meta`;
      ui.surface.setAttribute("aria-labelledby", ui.title.id);
      ui.surface.setAttribute("aria-describedby", ui.meta.id);
      function current() {
        return mounted === ui && node.parentElement === root ? record.state.dialog : null;
      }
      ui.textarea.addEventListener("input", () => {
        const state = current();
        if (state && state.busy == null) {
          remember(ui);
          record.setDraft(ui.textarea.value);
        }
      });
      for (const event of ["selectionchange", "select", "scroll", "blur"]) {
        ui.textarea.addEventListener(event, () => {
          if (current()) remember(ui);
        });
      }
      ui.retry.addEventListener("click", () => {
        const state = current();
        if (state && state.busy == null) record.retryPreview();
      });
      ui.apply.addEventListener("click", () => {
        const state = current();
        if (state && state.busy == null && state.text?.trim()) record.applyPreview();
      });
      ui.cancel.addEventListener("click", () => {
        const state = current();
        if (state && state.busy !== "apply") record.dismissPreview();
      });
      root.appendChild(node);
      return ui;
    }
    function text(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }
    function render(view, record, options) {
      const root = view?.root;
      const state = record?.state?.dialog;
      if (!root?.isConnected || !state) {
        detach();
        return;
      }
      const fresh = mounted?.view !== view || mounted?.record !== record || mounted?.node.parentElement !== root;
      if (fresh) {
        detach();
        mounted = mount(root, view, record);
      }
      const { surface, title, meta, textarea, note, retry, cancel, apply } = mounted;
      const { range, preview, busy } = state;
      const revision = record.state.previewRevision ?? preview;
      const changedPreview = mounted.revision !== revision;
      mounted.revision = revision;
      const saved = editorPositions.get(record);
      const restore = fresh && saved?.revision === revision ? saved : null;
      const titleText = uiText("previewTitle");
      const route = [preview?.provider, preview?.model].filter(Boolean).join("/");
      text(title, titleText);
      text(meta, uiText("previewMeta", { from: range.start, to: range.end, n: range.count }) + (route ? ` · ${route}` : ""));
      text(retry, uiText("regenerate"));
      text(cancel, uiText("cancel"));
      text(apply, uiText("apply"));
      textarea.setAttribute("aria-label", titleText);
      const draft = state.text ?? "";
      if (textarea.value !== draft) textarea.value = draft;
      textarea.readOnly = busy != null;
      retry.disabled = busy != null;
      apply.disabled = busy != null || !draft.trim();
      cancel.disabled = busy === "apply";
      surface.setAttribute("aria-busy", String(busy != null));
      note.toggleAttribute("data-crd-error", Boolean(state.note) && busy == null);
      text(note, state.note || (busy === "apply" ? uiText("applying") : busy === "retry" ? uiText("regenerating") : ""));
      const doc = root.ownerDocument;
      const active = doc.activeElement;
      const activeConversation = active?.closest("[data-conversation-content]");
      const focusInside = activeConversation === root || !activeConversation && (active === doc.body || active?.closest("[data-compact-region-panel]"));
      if (fresh && options?.focus === true && busy == null && focusInside) {
        textarea.focus({ preventScroll: true });
      }
      if (fresh || changedPreview) {
        textarea.setSelectionRange(restore?.start ?? 0, restore?.end ?? 0, restore?.direction ?? "none");
        textarea.scrollTop = restore?.top ?? 0;
        textarea.scrollLeft = restore?.left ?? 0;
      }
    }
    return { render, detach };
  }

  // src/client/selection/quick-map.js
  function createMapView({ state, uiText, selectedKeys, getPanel, review, renderPanel, schedule }) {
    var SIZE = 28;
    var GAP = 6;
    var ROW_GAP = 12;
    var ROWS = 3;
    var wrap = null;
    var view = null;
    var grid = null;
    var bar = null;
    var thumb = null;
    var tip = null;
    var tipText = "";
    var painted = {};
    var tiles = [];
    var signature = null;
    var offset = 0;
    var cols = 4;
    var hovered = null;
    var dragFrom = 0;
    var barPointer = null;
    var listenerController = null;
    var moved = false;
    var draft = null;
    var snapshot = null;
    var tapInfo = null;
    var longTimer = 0;
    var lastPointerType = "mouse";
    var suppressHover = false;
    var viewDrag = null;
    var open = window.innerWidth >= 720;
    function snippetOf(slot) {
      if (slot.kind === "checkpoint") {
        var raw = String(slot.summary ?? slot.preview ?? "");
        var lines = raw.split("\n");
        for (var i = 0; i < lines.length; i += 1) {
          var line = lines[i].replace(/\s+/g, " ").trim();
          if (line.length === 0) continue;
          if (line.charAt(0) === "#") continue;
          return line.length > 30 ? line.slice(0, 30) + "…" : line;
        }
        var flat = raw.replace(/\s+/g, " ").trim();
        if (flat.length > 0) return flat.length > 30 ? flat.slice(0, 30) + "…" : flat;
        return uiText("mapUnloaded");
      }
      var text = String(slot.preview ?? "").replace(/\s+/g, " ").trim();
      if (text.length > 0) return text.length > 22 ? text.slice(0, 22) + "…" : text;
      return uiText("mapUnloaded");
    }
    function describe(tile) {
      var slot = tile.__slot;
      var lines = [];
      if (slot.kind === "checkpoint") {
        lines.push(uiText("cardSlot") + " " + slot.seq);
        lines.push(snippetOf(slot));
        lines.push(uiText("mapCardMeta", { n: Number(slot.shadowed) || 0 }));
      } else {
        lines.push(uiText("turnSlot") + slot.turn);
        lines.push(snippetOf(slot));
        lines.push(slot.goal ? uiText("mapGoalMeta") : slot.fragment ? uiText("fragmentBadge") : uiText("mapTurnMeta"));
      }
      if (tile.getAttribute("data-warn") !== null) lines.push(uiText("mapSingleCard"));
      return lines.join("\n");
    }
    function showTip(tile) {
      if (tip === null) {
        tip = document.createElement("div");
        tip.setAttribute("data-compact-region-tip", "");
        wrap.appendChild(tip);
        tipText = "";
      }
      var text = describe(tile);
      if (text !== tipText) {
        tip.textContent = text;
        tipText = text;
      }
      var panel = getPanel();
      var box = panel !== null ? panel.getBoundingClientRect() : wrap.getBoundingClientRect();
      var width = Math.max(120, Math.min(220, window.innerWidth - 16));
      tip.style.maxWidth = width + "px";
      var tw = tip.offsetWidth || width;
      var th = tip.offsetHeight || 44;
      var left = Math.min(Math.max(8, box.left), Math.max(8, window.innerWidth - tw - 8));
      var top = box.top - th - 8;
      if (top < 8) top = box.bottom + 8;
      if (top + th > window.innerHeight - 8) top = Math.max(8, box.top - th - 8);
      tip.style.left = Math.round(left) + "px";
      tip.style.top = Math.round(top) + "px";
    }
    function hideTip() {
      if (tip !== null) {
        try {
          tip.remove();
        } catch (error) {
        }
        tip = null;
        tipText = "";
      }
    }
    function paint() {
      var picked = selectedKeys();
      var single = picked.length === 1 && picked[0].key.slice(0, 1) === "c";
      var headKey = draft?.head ?? null;
      for (var i = 0; i < tiles.length; i += 1) {
        var tile = tiles[i];
        var on = state.selected[tile.__key] === true;
        var warn = single && on;
        var isHead = tile.__key === headKey;
        var want = (on ? "1" : "0") + (warn ? "1" : "0") + (isHead ? "1" : "0");
        if (painted[i] === want) continue;
        painted[i] = want;
        if (on) tile.setAttribute("data-on", "");
        else tile.removeAttribute("data-on");
        if (warn) tile.setAttribute("data-warn", "");
        else tile.removeAttribute("data-warn");
        if (isHead) tile.setAttribute("data-head", "");
        else tile.removeAttribute("data-head");
      }
      if (hovered !== null) showTip(hovered);
    }
    function selectRange(from, to) {
      var lo = Math.min(from, to);
      var hi = Math.max(from, to);
      state.selected = {};
      for (var i = lo; i <= hi; i += 1) {
        if (tiles[i] !== void 0) state.selected[tiles[i].__key] = true;
      }
      state.gapKey = null;
      review();
      renderPanel();
      paint();
      schedule();
    }
    function indexOfTile(tile) {
      if (tile === null || tile === void 0) return -1;
      if (tile.parentElement !== grid) return -1;
      return typeof tile.__index === "number" ? tile.__index : -1;
    }
    function onlyOneCard() {
      var picked = selectedKeys();
      return picked.length === 1 && picked[0].key.slice(0, 1) === "c";
    }
    function canPick() {
      return (state.phase ?? "selecting") === "selecting";
    }
    function applyPick(index) {
      if (!canPick()) return;
      var tile = tiles[index];
      if (!tile) return;
      var anchor = draft === null ? -1 : tiles.findIndex((entry) => entry.__key === draft.anchor);
      if (anchor === -1) {
        snapshot = {};
        for (var k in state.selected) if (state.selected[k] === true) snapshot[k] = true;
        draft = { anchor: tile.__key, head: tile.__key };
        selectRange(index, index);
        return;
      }
      draft.head = tile.__key;
      selectRange(anchor, index);
      if (onlyOneCard()) return;
      draft = null;
      snapshot = null;
      paint();
      schedule();
    }
    function clearLong() {
      if (longTimer !== 0) {
        window.clearTimeout(longTimer);
        longTimer = 0;
      }
    }
    function onTileDown(event) {
      var tile = tileFrom(event);
      clearLong();
      tapInfo = null;
      if (tile === null) return;
      var index = indexOfTile(tile);
      if (index === -1) return;
      lastPointerType = event.pointerType || "mouse";
      tapInfo = { id: event.pointerId, at: Date.now(), x: event.clientX, y: event.clientY, index, fired: false };
      if (lastPointerType === "mouse" || !canPick()) return;
      longTimer = window.setTimeout(function() {
        longTimer = 0;
        if (!canPick() || tapInfo === null || tapInfo.id !== event.pointerId || tapInfo.fired) return;
        tapInfo.fired = true;
        applyPick(tapInfo.index);
      }, 500);
    }
    function onTileUp(event) {
      var info = tapInfo;
      if (info === null || info.id !== event.pointerId) return;
      clearLong();
      tapInfo = null;
      var moved2 = Math.max(Math.abs(event.clientX - info.x), Math.abs(event.clientY - info.y));
      if (moved2 > 8) return;
      if (info.fired) return;
      if (lastPointerType === "mouse") {
        applyPick(info.index);
        return;
      }
      if (tiles[info.index] !== void 0) showTip(tiles[info.index]);
    }
    function cancelDraft() {
      if (draft === null) return;
      draft = null;
      state.selected = snapshot === null ? {} : snapshot;
      snapshot = null;
      state.gapKey = null;
      review();
      renderPanel();
      paint();
      schedule();
    }
    function onContextMenu(event) {
      if (lastPointerType !== "mouse") {
        event.preventDefault();
        return;
      }
      if (draft === null || !canPick()) return;
      event.preventDefault();
      cancelDraft();
    }
    function rowStep() {
      return SIZE + ROW_GAP;
    }
    function rowsTotal() {
      return Math.max(1, Math.ceil(tiles.length / cols));
    }
    function maxOffset() {
      return Math.max(0, (rowsTotal() - ROWS) * rowStep());
    }
    function applyOffset() {
      offset = Math.max(0, Math.min(maxOffset(), offset));
      if (grid !== null) grid.style.transform = "translateY(" + -offset + "px)";
      if (wrap === null) return;
      if (maxOffset() > 0) wrap.setAttribute("data-scrollable", "");
      else wrap.removeAttribute("data-scrollable");
      if (thumb !== null && view !== null) {
        var track = view.clientHeight;
        var height = Math.max(18, Math.round(track * Math.min(1, ROWS / rowsTotal())));
        var range = Math.max(0, track - height);
        var ratio = maxOffset() === 0 ? 0 : offset / maxOffset();
        thumb.style.height = height + "px";
        thumb.style.top = Math.round(range * ratio) + "px";
      }
    }
    function layout() {
      if (wrap === null) return;
      wrap.style.width = "100%";
      var panel = getPanel();
      var room = (panel !== null ? panel.clientWidth : wrap.clientWidth) - 24;
      if (room < 60) room = wrap.clientWidth - 24;
      if (room < 60) return;
      cols = Math.max(2, Math.min(10, Math.floor((room + GAP) / (SIZE + GAP))));
      if (grid !== null) grid.style.gridTemplateColumns = "repeat(" + cols + ", " + SIZE + "px)";
      if (view !== null) {
        view.style.height = ROWS * SIZE + (ROWS - 1) * ROW_GAP + 8 + "px";
        view.style.overflowX = "hidden";
      }
      if (bar !== null) bar.style.height = ROWS * SIZE + (ROWS - 1) * ROW_GAP + 8 + "px";
      applyOffset();
    }
    function build() {
      var slots = Array.isArray(state.slots) ? state.slots : [];
      var sig = "";
      for (var s = 0; s < slots.length; s += 1) {
        sig += (slots[s].kind === "checkpoint" ? "c" + slots[s].seq : "t" + slots[s].turn) + ",";
      }
      if (sig === signature) return;
      signature = sig;
      hideTip();
      hovered = null;
      grid.innerHTML = "";
      tiles = [];
      painted = {};
      for (var i = 0; i < slots.length; i += 1) {
        var slot = slots[i];
        var tile = document.createElement("div");
        tile.setAttribute("data-map-tile", "");
        tile.setAttribute("data-kind", slot.kind === "checkpoint" ? "card" : "turn");
        if (slot.kind === "checkpoint") {
          tile.setAttribute("data-seq", String(slot.seq));
        } else {
          tile.setAttribute("data-turn", String(slot.turn));
          if (slot.fragment) tile.setAttribute("data-fragment", "");
        }
        tile.__slot = slot;
        tile.__index = i;
        tile.__key = slot.kind === "checkpoint" ? "c:" + slot.seq : "t:" + slot.turn;
        grid.appendChild(tile);
        tiles.push(tile);
      }
      if (draft !== null) {
        if (!tiles.some((tile2) => tile2.__key === draft.anchor)) {
          draft = null;
          snapshot = null;
        } else if (!tiles.some((tile2) => tile2.__key === draft.head)) {
          draft.head = draft.anchor;
        }
      }
    }
    function setOpen(next) {
      open = next;
      if (wrap === null) return;
      if (open) wrap.setAttribute("data-open", "");
      else {
        wrap.removeAttribute("data-open");
        hideTip();
        hovered = null;
      }
      var caret = wrap.querySelector("[data-map-caret]");
      if (caret !== null) caret.textContent = open ? "▾" : "▸";
      if (open && wrap.parentElement !== null) layout();
    }
    function onWheel(event) {
      if (maxOffset() === 0) return;
      event.preventDefault();
      event.stopPropagation();
      offset += event.deltaY > 0 ? rowStep() : -rowStep();
      applyOffset();
    }
    function scrollToPointer(clientY) {
      if (thumb === null || bar === null || view === null) return;
      var track = view.clientHeight;
      var range = Math.max(1, track - thumb.offsetHeight);
      var box = bar.getBoundingClientRect();
      var y = Math.min(range, Math.max(0, clientY - box.top - dragFrom));
      offset = maxOffset() === 0 ? 0 : y / range * maxOffset();
      applyOffset();
    }
    function onViewDown(event) {
      suppressHover = false;
      if (event.target !== null && typeof event.target.closest === "function" && event.target.closest("[data-map-bar]") !== null) return;
      moved = false;
      viewDrag = { id: event.pointerId, y: event.clientY, offset };
      try {
        view.setPointerCapture(event.pointerId);
      } catch (error) {
      }
    }
    function onViewMove(event) {
      if (viewDrag === null || viewDrag.id !== event.pointerId) return;
      var delta = viewDrag.y - event.clientY;
      if (Math.abs(delta) < 2) return;
      if (Math.abs(delta) > 6) {
        moved = true;
        clearLong();
      }
      event.preventDefault();
      offset = viewDrag.offset + delta;
      applyOffset();
    }
    function onViewUp(event) {
      if (viewDrag?.id !== event.pointerId) return;
      viewDrag = null;
      if (moved) suppressHover = true;
    }
    function onBarDown(event) {
      if (thumb === null) return;
      event.preventDefault();
      var rect = thumb.getBoundingClientRect();
      dragFrom = event.target === thumb ? event.clientY - rect.top : Math.round(thumb.offsetHeight / 2);
      barPointer = event.pointerId;
      try {
        bar.setPointerCapture(event.pointerId);
      } catch (error) {
      }
      scrollToPointer(event.clientY);
    }
    function onBarMove(event) {
      if (barPointer !== event.pointerId || bar === null) return;
      event.preventDefault();
      scrollToPointer(event.clientY);
    }
    function onPointerUp(event) {
      onViewUp(event);
      onTileUp(event);
      if (barPointer === event.pointerId) barPointer = null;
    }
    function onPointerCancel(event) {
      onViewUp(event);
      if (tapInfo?.id === event.pointerId) {
        clearLong();
        tapInfo = null;
      }
      if (barPointer === event.pointerId) barPointer = null;
    }
    function tileFrom(event) {
      var el = event.target;
      if (el === null || el === void 0 || typeof el.closest !== "function") return null;
      return el.closest("[data-map-tile]");
    }
    function onOver(event) {
      var tile = tileFrom(event);
      if (tile === null) return;
      hovered = tile;
      if (viewDrag !== null || suppressHover) {
        showTip(tile);
        return;
      }
      var index = indexOfTile(tile);
      if (canPick() && draft !== null && index !== -1 && tile.__key !== draft.head) {
        var anchor = tiles.findIndex((entry) => entry.__key === draft.anchor);
        if (anchor !== -1) {
          draft.head = tile.__key;
          selectRange(anchor, index);
        }
      }
      showTip(tile);
    }
    function onOut(event) {
      if (lastPointerType !== "mouse" || event && event.pointerType && event.pointerType !== "mouse") return;
      var tile = tileFrom(event);
      if (tile === null) return;
      if (hovered === tile) hovered = null;
      hideTip();
    }
    function buildDom() {
      if (wrap !== null) return;
      wrap = document.createElement("div");
      listenerController = new AbortController();
      var signal = listenerController.signal;
      wrap.setAttribute("data-compact-region-map", "");
      var head = document.createElement("div");
      head.setAttribute("data-map-toggle", "");
      var label = document.createElement("span");
      label.textContent = uiText("quickSelect");
      var caret = document.createElement("span");
      caret.setAttribute("data-map-caret", "");
      head.appendChild(label);
      head.appendChild(caret);
      head.addEventListener("click", function() {
        setOpen(!open);
      }, { signal });
      var body = document.createElement("div");
      body.setAttribute("data-map-body", "");
      view = document.createElement("div");
      view.setAttribute("data-map-view", "");
      grid = document.createElement("div");
      grid.setAttribute("data-map-grid", "");
      bar = document.createElement("div");
      bar.setAttribute("data-map-bar", "");
      thumb = document.createElement("div");
      thumb.setAttribute("data-map-thumb", "");
      view.appendChild(grid);
      bar.appendChild(thumb);
      body.appendChild(view);
      body.appendChild(bar);
      wrap.appendChild(head);
      wrap.appendChild(body);
      view.addEventListener("wheel", onWheel, { passive: false, signal });
      view.addEventListener("pointerdown", onViewDown, { signal });
      view.addEventListener("pointermove", onViewMove, { signal });
      window.addEventListener("pointerup", onPointerUp, { signal });
      window.addEventListener("pointercancel", onPointerCancel, { signal });
      bar.addEventListener("pointerdown", onBarDown, { signal });
      bar.addEventListener("pointermove", onBarMove, { signal });
      grid.addEventListener("pointerover", onOver, { signal });
      grid.addEventListener("pointerout", onOut, { signal });
      grid.addEventListener("pointerdown", onTileDown, { signal });
      wrap.addEventListener("contextmenu", onContextMenu, { signal });
      setOpen(open);
    }
    function attach(parent) {
      if (!parent) return;
      buildDom();
      if (wrap.parentElement !== parent) parent.appendChild(wrap);
      refresh();
    }
    function refresh() {
      if (wrap === null) return;
      build();
      if (open) layout();
      paint();
    }
    function detach() {
      listenerController?.abort();
      listenerController = null;
      clearLong();
      tapInfo = null;
      viewDrag = null;
      barPointer = null;
      dragFrom = 0;
      suppressHover = false;
      moved = false;
      lastPointerType = "mouse";
      hideTip();
      hovered = null;
      tiles = [];
      painted = {};
      signature = null;
      wrap?.remove();
      wrap = null;
      view = null;
      grid = null;
      bar = null;
      thumb = null;
    }
    function destroy() {
      detach();
      draft = null;
      snapshot = null;
      offset = 0;
      cols = 4;
      open = window.innerWidth >= 720;
    }
    return { attach, refresh, detach, destroy };
  }

  // src/client/selection/model.js
  function createSelectionModel(state, uiText, review) {
    function slotKeys() {
      var list = [];
      if (!Array.isArray(state.slots)) return list;
      for (var i = 0; i < state.slots.length; i += 1) {
        var slot = state.slots[i];
        if (slot.kind === "turn") list.push({ key: "t:" + slot.turn, label: "t" + slot.turn, turn: slot.turn });
        else if (slot.kind === "checkpoint") list.push({ key: "c:" + slot.seq, label: uiText("cardSlot") + String(slot.seq).slice(-4), seq: slot.seq });
      }
      return list;
    }
    function selectedKeys() {
      var out = [];
      var entries = slotKeys();
      for (var i = 0; i < entries.length; i += 1) if (state.selected[entries[i].key] === true) out.push(entries[i]);
      return out;
    }
    function contiguous() {
      var entries = slotKeys();
      var picked = [];
      for (var i = 0; i < entries.length; i += 1) if (state.selected[entries[i].key] === true) picked.push(i);
      if (picked.length === 0) return false;
      for (var k = 1; k < picked.length; k += 1) if (picked[k] !== picked[k - 1] + 1) return false;
      return true;
    }
    function gapOf() {
      var entries = slotKeys();
      var first = -1;
      var last = -1;
      for (var i = 0; i < entries.length; i += 1) {
        if (state.selected[entries[i].key] !== true) continue;
        if (first === -1) first = i;
        last = i;
      }
      if (first === -1 || last === first) return null;
      var missing = [];
      for (var j = first; j <= last; j += 1) {
        if (state.selected[entries[j].key] !== true) missing.push(j);
      }
      if (missing.length === 0) return null;
      return { entries, missing };
    }
    function toggleKey(key) {
      var entries = slotKeys();
      var index = -1;
      for (var i = 0; i < entries.length; i += 1) if (entries[i].key === key) {
        index = i;
        break;
      }
      if (index === -1) return;
      var picked = [];
      for (var j = 0; j < entries.length; j += 1) if (state.selected[entries[j].key] === true) picked.push(j);
      if (state.selected[key] === true) {
        delete state.selected[key];
      } else if (picked.length === 0) {
        state.selected[key] = true;
      } else {
        var min = picked[0];
        var max = picked[picked.length - 1];
        if (index < min) {
          for (var a = index; a <= min; a += 1) state.selected[entries[a].key] = true;
        } else if (index > max) {
          for (var b = max; b <= index; b += 1) state.selected[entries[b].key] = true;
        } else {
          state.selected[key] = true;
        }
      }
      state.gapKey = null;
      review();
    }
    return { slotKeys, selectedKeys, contiguous, gapOf, toggleKey };
  }

  // src/client/selection/workflows.js
  var CHANNEL = "/compact-region";
  var MEASURE_DEBOUNCE_MS = 140;
  function createSessionWorkflows({ getRpc, uiText, timers = globalThis }) {
    const records = /* @__PURE__ */ new Map();
    const subscribers = /* @__PURE__ */ new Map();
    const pendingMeasures = /* @__PURE__ */ new Set();
    let disposed = false;
    const get = (sessionId) => records.get(sessionId)?.record ?? null;
    function notify(sessionId) {
      const listeners = subscribers.get(sessionId);
      if (!listeners) return;
      for (const listener of [...listeners]) {
        if (!listeners.has(listener)) continue;
        try {
          listener(get(sessionId));
        } catch (error) {
          console.warn("[compact-region] workflow subscriber failed", error);
        }
      }
    }
    function subscribe(sessionId, onChange) {
      if (disposed) return () => {
      };
      let listeners = subscribers.get(sessionId);
      if (!listeners) subscribers.set(sessionId, listeners = /* @__PURE__ */ new Set());
      const listener = (value) => onChange(value);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size && subscribers.get(sessionId) === listeners) subscribers.delete(sessionId);
      };
    }
    function remove(sessionId, entry, abort) {
      if (records.get(sessionId) !== entry) return false;
      records.delete(sessionId);
      entry.stop(abort);
      notify(sessionId);
      return true;
    }
    function cancel(sessionId) {
      const entry = records.get(sessionId);
      if (!entry || entry.record.state.dialog?.busy === "apply" || entry.record.state.phase === "applied") return false;
      return remove(sessionId, entry, true);
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      const entries = [...records];
      records.clear();
      for (const [, entry] of entries) entry.stop(true);
      for (const controller of pendingMeasures) controller.abort();
      pendingMeasures.clear();
      for (const [sessionId] of entries) notify(sessionId);
      subscribers.clear();
    }
    function open(sessionId, fromTurn) {
      if (disposed || typeof sessionId !== "string" || sessionId.length === 0) return null;
      const existing = get(sessionId);
      if (existing) return existing;
      const entry = createRecord(sessionId, fromTurn);
      records.set(sessionId, entry);
      void entry.load();
      return entry.record;
    }
    function createRecord(sessionId, fromTurn) {
      const state = {
        active: true,
        selected: {},
        slots: [],
        selectable: {},
        note: "",
        busy: false,
        gapKey: null,
        tokens: "",
        panelPos: null,
        phase: "loading",
        dialog: null,
        receipt: null,
        previewRevision: 0
      };
      let main = null;
      let measureTimer = null;
      let wantedMeasure = null;
      let measuring = null;
      const current = () => !disposed && get(sessionId) === record;
      const owns = (operation) => current() && main === operation && !operation.controller.signal.aborted;
      const record = {
        sessionId,
        state,
        model: createSelectionModel(state, uiText, review),
        review,
        retryLoad,
        generate,
        retryPreview,
        applyPreview,
        dismissPreview,
        setDraft,
        consumeReceipt
      };
      const entry = { record, load, stop };
      function begin() {
        const operation = { controller: new AbortController() };
        main = operation;
        return operation;
      }
      function stop(abort) {
        state.active = false;
        const abandoned = main;
        main = null;
        if (abort) abandoned?.controller.abort();
        if (measureTimer !== null) timers.clearTimeout(measureTimer);
        measureTimer = null;
        wantedMeasure = null;
        if (abort && measuring) {
          measuring.controller.abort();
          pendingMeasures.delete(measuring.controller);
        }
        measuring = null;
      }
      function request(method, payload, operation) {
        const rpc = getRpc();
        if (!rpc || typeof rpc.call !== "function") throw new Error(uiText("errConnection"));
        return rpc.call(CHANNEL, method, { ...payload, sessionId }, operation.controller.signal);
      }
      function message(error, fallback) {
        if (error?.code === "compact-region/stale-range") return uiText("errSelectionChanged");
        return error?.message || fallback;
      }
      function caught(error) {
        return message(error, String(error));
      }
      async function load() {
        if (!current() || main || state.phase !== "loading" && state.phase !== "load-error") return false;
        const operation = begin();
        state.phase = "loading";
        state.busy = true;
        state.note = uiText("loading");
        notify(sessionId);
        if (!owns(operation)) return false;
        let result;
        try {
          result = await request("turns", {}, operation);
        } catch (error) {
          result = { ok: false, error: { message: caught(error) } };
        }
        if (!owns(operation)) return false;
        main = null;
        state.busy = false;
        if (!result?.ok || !Array.isArray(result.value?.slots)) {
          state.phase = "load-error";
          state.note = message(result?.error, uiText("errRead"));
          notify(sessionId);
          return false;
        }
        state.slots = result.value.slots;
        const entries = record.model.slotKeys();
        let started = false;
        for (const [index, slot] of entries.entries()) {
          state.selectable[slot.key] = true;
          if (slot.key === `t:${fromTurn}`) started = true;
          if (typeof fromTurn === "number" ? started : index === entries.length - 1) state.selected[slot.key] = true;
        }
        state.phase = "selecting";
        review();
        return true;
      }
      function retryLoad() {
        return state.phase === "load-error" ? load() : Promise.resolve(false);
      }
      function review() {
        if (!current() || state.phase !== "selecting") return;
        const gap = record.model.gapOf();
        state.note = gap ? uiText("gapNotice", { n: gap.missing.length }) : "";
        queueMeasure(record.model.selectedKeys().map((slot) => slot.key));
        notify(sessionId);
      }
      function queueMeasure(keys) {
        const signature = keys.join(",");
        if (wantedMeasure?.signature === signature) return;
        if (measureTimer !== null) timers.clearTimeout(measureTimer);
        measureTimer = null;
        wantedMeasure = { keys, signature };
        state.tokens = "";
        if (keys.length) {
          measureTimer = timers.setTimeout(() => {
            measureTimer = null;
            void measure();
          }, MEASURE_DEBOUNCE_MS);
        }
      }
      async function measure() {
        const intent = wantedMeasure;
        if (!current() || measuring || measureTimer !== null || !intent?.keys.length) return;
        const operation = { controller: new AbortController() };
        measuring = operation;
        pendingMeasures.add(operation.controller);
        try {
          const result = await request("measure", { keys: intent.keys }, operation);
          if (!current() || measuring !== operation || wantedMeasure !== intent || !result?.ok || !result.value) return;
          const tokens = Number(result.value.tokens);
          const windowSize = Number(result.value.contextWindow);
          if (tokens > 0 && Number.isFinite(tokens)) {
            state.tokens = tokens >= 1e3 ? (tokens / 1e3).toFixed(1) + "k" : String(tokens);
            if (windowSize > 0 && Number.isFinite(windowSize)) state.tokens += ` (${(tokens / windowSize * 100).toFixed(1)}%)`;
            notify(sessionId);
          }
        } catch {
        } finally {
          pendingMeasures.delete(operation.controller);
          if (measuring === operation) {
            measuring = null;
            if (wantedMeasure !== intent) void measure();
          }
        }
      }
      function initialFailure(operation, note) {
        if (!owns(operation)) return false;
        main = null;
        state.phase = "selecting";
        state.busy = false;
        state.note = note;
        notify(sessionId);
        return false;
      }
      function validRange(range) {
        return Number.isSafeInteger(range?.start) && range.start >= 0 && Number.isSafeInteger(range?.end) && range.end >= 0;
      }
      function validPreview(preview) {
        return typeof preview?.text === "string" && typeof preview.selectionToken === "string" && preview.selectionToken.length > 0;
      }
      function showPreview(range, preview) {
        state.phase = "preview";
        state.busy = false;
        state.note = "";
        state.previewRevision += 1;
        state.dialog = { range, preview, text: preview.text, busy: null, note: "" };
        notify(sessionId);
      }
      async function generate() {
        if (!current() || main || state.phase !== "selecting") return false;
        if (!record.model.contiguous()) {
          state.note = uiText("errNotContiguous");
          notify(sessionId);
          return false;
        }
        const keys = record.model.selectedKeys().map((slot) => slot.key);
        const operation = begin();
        state.phase = "generating";
        state.busy = true;
        state.note = uiText("generating");
        notify(sessionId);
        if (!owns(operation)) return false;
        try {
          const range = await request("range", { keys }, operation);
          if (!owns(operation)) return false;
          if (!range?.ok || !validRange(range.value)) {
            return initialFailure(operation, range?.error?.code === "compact-region/stale-range" ? uiText("errSelectionChanged") : uiText("errRange", { message: message(range?.error, uiText("errInvalidRange")) }));
          }
          const { start, end } = range.value;
          const preview = await request("preview", { start, end }, operation);
          if (!owns(operation)) return false;
          if (!preview?.ok || !validPreview(preview.value)) {
            return initialFailure(operation, preview?.error?.code === "compact-region/stale-range" ? uiText("errSelectionChanged") : uiText("errSummary", { message: message(preview?.error, uiText("errGenerate")) }));
          }
          main = null;
          showPreview(range.value, preview.value);
          return true;
        } catch (error) {
          return initialFailure(operation, uiText("errRequest", { message: caught(error) }));
        }
      }
      async function runDialog(action) {
        const dialog = state.dialog;
        if (!current() || main || !dialog || state.phase !== "preview") return false;
        const operation = begin();
        const { start, end } = dialog.range;
        const payload = action === "apply" ? { start, end, text: dialog.text, selectionToken: dialog.preview.selectionToken } : { start, end };
        dialog.busy = action;
        dialog.note = uiText(action === "apply" ? "applying" : "regenerating");
        notify(sessionId);
        if (!owns(operation) || state.dialog !== dialog) return false;
        let result;
        try {
          result = await request(action === "apply" ? "apply" : "preview", payload, operation);
        } catch (error) {
          result = { ok: false, error: { message: caught(error) } };
        }
        if (!owns(operation) || state.dialog !== dialog) return false;
        main = null;
        const goodValue = action === "apply" ? Number.isSafeInteger(result?.value?.seq) && result.value.seq >= 0 : validPreview(result?.value);
        if (!result?.ok || !goodValue) {
          dialog.busy = null;
          dialog.note = message(result?.error, uiText(action === "apply" ? "errApply" : "errGenerate"));
          notify(sessionId);
          return false;
        }
        if (action === "retry") {
          showPreview(dialog.range, result.value);
        } else {
          if (measureTimer !== null) timers.clearTimeout(measureTimer);
          measureTimer = null;
          wantedMeasure = null;
          Object.assign(state, {
            active: false,
            selected: {},
            slots: [],
            selectable: {},
            note: "",
            busy: false,
            gapKey: null,
            tokens: "",
            panelPos: null,
            phase: "applied",
            dialog: null,
            receipt: { seq: result.value.seq, start },
            previewRevision: 0
          });
          notify(sessionId);
        }
        return true;
      }
      function retryPreview() {
        return runDialog("retry");
      }
      function applyPreview() {
        return runDialog("apply");
      }
      function dismissPreview() {
        if (!current() || state.phase !== "preview" || !state.dialog || state.dialog.busy === "apply") return false;
        const abandoned = main;
        main = null;
        abandoned?.controller.abort();
        state.dialog = null;
        state.phase = "selecting";
        review();
        return true;
      }
      function setDraft(text) {
        if (!current() || state.phase !== "preview" || !state.dialog || state.dialog.busy !== null || typeof text !== "string") return false;
        if (state.dialog.text !== text) {
          state.dialog.text = text;
          notify(sessionId);
        }
        return true;
      }
      function consumeReceipt() {
        const receipt = current() && state.phase === "applied" ? state.receipt : null;
        if (!receipt) return null;
        state.receipt = null;
        return remove(sessionId, entry, false) ? receipt : null;
      }
      return entry;
    }
    return { get, open, subscribe, cancel, dispose };
  }

  // src/client/selection/view-lifecycle.js
  function createWorkflowViews({ workflows, isEligible, makePresentation, reveal }) {
    const sessions = /* @__PURE__ */ new Map();
    let disposed = false;
    function stopReveal(binding) {
      binding.delivery?.controller.abort();
      binding.delivery = null;
    }
    function reconcile(binding, changedView) {
      if (disposed) return;
      const record = workflows.get(binding.id);
      if (binding.record !== record) {
        stopReveal(binding);
        binding.presentation?.dispose();
        binding.presentation = null;
        binding.record = record;
      }
      if (!record) {
        binding.view = null;
        if (binding.views.size === 0) {
          binding.unsubscribe();
          sessions.delete(binding.id);
        }
        return;
      }
      const preferred = binding.preferred;
      const view = preferred && binding.views.has(preferred) && isEligible(preferred) ? preferred : [...binding.views.keys()].find(isEligible) ?? null;
      if (binding.view !== view) {
        binding.presentation?.detach();
        stopReveal(binding);
        binding.view = view;
      }
      if (record?.state.receipt) {
        binding.presentation?.dispose();
        binding.presentation = null;
        if (view && !binding.delivery) {
          const delivery = { controller: new AbortController() };
          binding.delivery = delivery;
          reveal(view, record.state.receipt, delivery.controller.signal, () => {
            if (binding.delivery === delivery && !delivery.controller.signal.aborted) record.consumeReceipt();
          });
        }
      } else if (view) {
        binding.presentation ??= makePresentation(record);
        binding.presentation.attach(view);
        if (view === changedView) binding.presentation.structureChanged();
        binding.presentation.render();
      }
    }
    function bind(view) {
      if (disposed) return () => {
      };
      const id = view.sessionId;
      let binding = sessions.get(id);
      if (!binding) {
        binding = { id, views: /* @__PURE__ */ new Map(), preferred: null, view: null, record: null, presentation: null, delivery: null };
        sessions.set(id, binding);
        binding.unsubscribe = workflows.subscribe(id, () => reconcile(binding));
      }
      if (binding.views.has(view)) return binding.views.get(view);
      const stop = view.subscribe(() => reconcile(binding, view));
      const detach = () => {
        if (!binding.views.delete(view)) return;
        stop();
        if (binding.preferred === view) binding.preferred = null;
        reconcile(binding);
      };
      binding.views.set(view, detach);
      reconcile(binding);
      return detach;
    }
    function enter(view, fromTurn) {
      if (disposed || !isEligible(view)) return;
      bind(view);
      const binding = sessions.get(view.sessionId);
      binding.preferred = view;
      workflows.open(view.sessionId, fromTurn);
      reconcile(binding);
    }
    function disposeView(view) {
      sessions.get(view.sessionId)?.views.get(view)?.();
    }
    function dispose() {
      disposed = true;
      for (const binding of sessions.values()) {
        binding.unsubscribe();
        stopReveal(binding);
        binding.presentation?.dispose();
        for (const detach of binding.views.values()) detach();
      }
      sessions.clear();
    }
    return { bind, enter, disposeView, dispose };
  }

  // src/client/selection/controller.js
  function revealCheckpoint(view, seq, start, session, signal, onSettled = () => {
  }) {
    if (!Number.isSafeInteger(seq) || !isChatViewCurrent(view) || signal.aborted) return;
    let timer = 0;
    let stopped = false;
    const unsubscribe = view.subscribe(showWhenRendered);
    function stop() {
      if (stopped) return;
      stopped = true;
      unsubscribe();
      if (timer) window.clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
    function showWhenRendered() {
      if (stopped) return;
      if (signal.aborted || !isChatViewCurrent(view)) {
        stop();
        return;
      }
      const row = findCheckpointRow(view, seq);
      if (!row || row.hasAttribute("data-compact-region-hidden")) return;
      stop();
      row.scrollIntoView({ block: "center", inline: "nearest" });
      onSettled();
    }
    signal.addEventListener("abort", stop, { once: true });
    timer = window.setTimeout(() => {
      stop();
      if (!signal.aborted && isChatViewCurrent(view)) onSettled();
    }, 1e4);
    showWhenRendered();
    if (stopped) return;
    try {
      if (typeof session?.loadThrough === "function") {
        Promise.resolve(session.loadThrough(start)).then(showWhenRendered, () => {
        });
      }
    } catch {
    }
  }
  function createSelection(ctx, { uiText, refreshHiding }) {
    const workflows = createSessionWorkflows({ getRpc: () => ctx.get("connection")?.rpc, uiText });
    const views = createWorkflowViews({
      workflows,
      isEligible: (view) => chatFlow(view) !== null,
      makePresentation: (record) => createPresentation(record, uiText, () => workflows.cancel(record.sessionId)),
      reveal(view, receipt, signal, onShown) {
        refreshHiding(view);
        const session = ctx.get("sessions")?.binding?.(view.sessionId)?.session;
        revealCheckpoint(view, receipt.seq, receipt.start, session, signal, onShown);
      }
    });
    return {
      bindView: views.bind,
      enter: views.enter,
      disposeView: views.disposeView,
      dispose() {
        views.dispose();
        workflows.dispose();
      }
    };
  }
  function createPresentation(record, uiText, cancel) {
    const { state, model } = record;
    let view = null;
    let panel = null;
    let panelRow = null;
    let unmount = null;
    let frame = 0;
    const getView = () => view;
    const { selectedKeys, gapOf, toggleKey } = model;
    const { placePanel, renderPanel, onPanelDown, onPanelMove, onPanelUp, resetDrag } = createSelectionPanel({
      state,
      uiText,
      selectedKeys,
      gapOf,
      getView,
      getPanel: () => panel,
      getPanelRow: () => panelRow,
      refreshMap: () => map.refresh()
    });
    const map = createMapView({ state, uiText, selectedKeys, getPanel: () => panel, review: record.review, renderPanel, schedule });
    const dialog = createPreviewDialog({ uiText });
    const overlay = createSelectionOverlay({ state, uiText, getView, schedule, renderPanel, afterDraw() {
      placePanel();
      renderPanel();
    } });
    function onFlowClick(event) {
      if (state.phase !== "selecting" || !isChatViewCurrent(view)) return;
      const target = event.target;
      if (typeof target?.closest !== "function") return;
      if (target.closest('button, a, input, textarea, select, [role="button"], [contenteditable="true"]')) return;
      const row = target.closest(CHAT_ROW);
      if (!row || row.closest(CHAT_FLOW) !== chatFlow(view)) return;
      const key = rowKey(row);
      if (key === null || state.selectable[key] !== true) return;
      event.preventDefault();
      event.stopPropagation();
      toggleKey(key);
      schedule();
    }
    function schedule() {
      if (!panel || frame || !isChatViewCurrent(view)) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!isChatViewCurrent(view)) return;
        try {
          overlay.draw();
        } catch (error) {
          console.warn("[compact-region] draw failed", error);
        }
      });
    }
    function onGeometry() {
      overlay.invalidateDraw();
      schedule();
    }
    function onLayerClick(event) {
      if (!isChatViewCurrent(view)) return;
      const action = event.target?.closest?.("[data-act]")?.getAttribute("data-act");
      if (action === "cancel") cancel();
      else if (action === "go") void record.generate();
      else if (action === "jump") jumpToGap();
      else if (action === "retry-load") void record.retryLoad();
    }
    function jumpToGap() {
      if (state.phase !== "selecting") return;
      const gap = gapOf();
      if (!gap || !isChatViewCurrent(view)) return;
      const target = gap.entries[gap.missing[0]];
      state.gapKey = target.key;
      const found = chatRows(chatFlow(view)).find((row) => rowKey(row) === target.key);
      if (found) found.scrollIntoView({ block: "center" });
      else state.note = uiText("gapNotLoaded");
      schedule();
    }
    function onKey(event) {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || !isChatViewCurrent(view)) return;
      if (event.currentTarget === view.root && event.target?.closest?.("[data-conversation-content]") !== view.root) return;
      event.preventDefault();
      event.stopPropagation();
      if (state.dialog) record.dismissPreview();
      else cancel();
    }
    function attach(next) {
      if (view === next && panel !== null) return;
      detach();
      view = next;
      const { scroller, root } = view;
      scroller.setAttribute("data-cr-selecting", "");
      panel = document.createElement("div");
      panel.setAttribute("data-compact-region-panel", "");
      panelRow = document.createElement("div");
      panelRow.setAttribute("data-cr-row", "");
      panel.appendChild(panelRow);
      document.body.appendChild(panel);
      panel.addEventListener("click", onLayerClick, true);
      panel.addEventListener("keydown", onKey, true);
      panel.addEventListener("pointerdown", onPanelDown);
      panel.addEventListener("pointermove", onPanelMove);
      panel.addEventListener("pointerup", onPanelUp);
      panel.addEventListener("pointercancel", onPanelUp);
      const visualViewport = window.visualViewport;
      scroller.addEventListener("click", onFlowClick, true);
      scroller.addEventListener("scroll", schedule, true);
      scroller.addEventListener("scrollend", onGeometry, true);
      root.addEventListener("keydown", onKey, true);
      window.addEventListener("resize", onGeometry);
      visualViewport?.addEventListener("resize", onGeometry);
      visualViewport?.addEventListener("scroll", onGeometry);
      unmount = () => {
        scroller.removeAttribute("data-cr-selecting");
        scroller.removeEventListener("click", onFlowClick, true);
        scroller.removeEventListener("scroll", schedule, true);
        scroller.removeEventListener("scrollend", onGeometry, true);
        root.removeEventListener("keydown", onKey, true);
        window.removeEventListener("resize", onGeometry);
        visualViewport?.removeEventListener("resize", onGeometry);
        visualViewport?.removeEventListener("scroll", onGeometry);
        panel.remove();
        panel = null;
        panelRow = null;
      };
      placePanel();
      renderPanel();
      map.attach(panel);
      schedule();
    }
    function render() {
      if (!panel || !isChatViewCurrent(view)) return;
      const active = document.activeElement;
      const focus = view.root.contains(active) || panel.contains(active);
      panel.style.display = state.dialog ? "none" : "";
      if (!state.dialog) {
        renderPanel();
        map.refresh();
        schedule();
      }
      dialog.render(view, record, { focus });
    }
    function structureChanged() {
      overlay.markRowsDirty();
      schedule();
    }
    function detach() {
      dialog.detach();
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      overlay.dispose();
      map.detach();
      resetDrag();
      unmount?.();
      unmount = null;
      view = null;
    }
    return { attach, render, structureChanged, detach, dispose() {
      detach();
      map.destroy();
    } };
  }

  // src/client/entry.js
  window.__ModuleLoader__.load({
    id: "compact-region",
    factory: (require2) => {
      "use strict";
      var React = require2("react");
      var ReactDOM = require2("react-dom");
      var h = React.createElement;
      var { uiText, applyUiText, notifyUi, useUiRevision } = createUiText(React);
      var CardView = createCardView({ React, h, uiText, useUiRevision });
      var ArchivePane = createArchivePane({ React, h, uiText, CardView });
      return {
        name: "compact-region",
        inject: ["uiConversation", "slots", "connection", "sessions"],
        apply: function(ctx) {
          var hiding = createHiding(ctx);
          var selection = createSelection(ctx, { uiText, refreshHiding: hiding.refresh });
          var disposals = [];
          var active = true;
          var bootController = new AbortController();
          var tr = makeTranslator(void 0);
          disposals.push(ctx.inject(["locale"], function(scope) {
            var locale = scope.get("locale");
            if (locale === void 0 || locale === null || typeof locale.register !== "function") return void 0;
            var dispose = locale.register(LOCALE_NS, SETTINGS_TEXT);
            if (typeof locale.bind === "function") tr = makeTranslator(locale.bind(LOCALE_NS));
            return dispose;
          }));
          var cardStyle = null;
          function paintStyle() {
            if (cardStyle !== null) cardStyle.textContent = CARD_CSS + SELECT_STYLE + hidingCss(uiText);
          }
          if (typeof MutationObserver === "function") {
            var observer = new MutationObserver(function() {
              if (active) {
                notifyUi();
                paintStyle();
              }
            });
            observer.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
            disposals.push(() => observer.disconnect());
          }
          try {
            var boot = ctx.get("connection");
            if (boot !== void 0 && boot !== null && boot.rpc !== void 0) {
              boot.rpc.call("/compact-region", "ui", {}, bootController.signal).then(function(result) {
                if (active && result?.ok && result.value && typeof result.value === "object") {
                  applyUiText(result.value.ui);
                  paintStyle();
                }
              }).catch(function() {
              });
            }
          } catch (error) {
          }
          try {
            cardStyle = document.createElement("style");
            cardStyle.dataset.plugin = "compact-region";
            paintStyle();
            document.head.appendChild(cardStyle);
          } catch (error) {
            cardStyle = null;
          }
          var settingsDispose = null;
          try {
            settingsDispose = installSettingsCard(ctx, tr, { React, h, applyUiText: (map) => {
              applyUiText(map);
              paintStyle();
            }, useUiRevision });
          } catch (error) {
            settingsDispose = null;
          }
          try {
            disposals.push(
              ctx.inject(["uiConversation"], function(scope) {
                var ui = scope.get("uiConversation");
                if (!ui || !ui.events) return void 0;
                return ui.events.register(cardDefinition());
              })
            );
          } catch (error) {
          }
          try {
            disposals.push(
              ctx.slots.inject("conversation.chat.node", function() {
                return ctx.slots.register({ name: "conversation.chat.node", key: CARD_KIND }, function CardEntry(cardProps) {
                  var sessionId = cardProps.sessionId;
                  return h(CardView, Object.assign({}, cardProps, {
                    onArchive: function(data) {
                      var sidebar = ctx.get("sidebarRight");
                      if (sidebar === void 0 || typeof sidebar.openResource !== "function" || typeof sessionId !== "string") return;
                      if (typeof data.start !== "number" || typeof data.end !== "number") return;
                      sidebar.openResource(archiveAddress(sessionId, data.start, data.end, data.checkpointSeq));
                    }
                  }));
                });
              })
            );
          } catch (error) {
          }
          try {
            disposals.push(
              ctx.inject(["sidebarRightTabs"], function(scope) {
                return scope.sidebarRightTabs.register({
                  id: "compact-region",
                  kind: ARCHIVE_KIND,
                  patterns: ["dsh-resource://" + ARCHIVE_KIND + "/**"],
                  priority: "builtin",
                  canOpen: function(address) {
                    return typeof address === "string" && address.indexOf("dsh-resource://" + ARCHIVE_KIND + "/") === 0;
                  },
                  title: function() {
                    return uiText("archiveButton");
                  }
                });
              })
            );
          } catch (error) {
          }
          try {
            disposals.push(
              ctx.slots.inject("sidebar.right.pane.tab", function() {
                return ctx.slots.register({ name: "sidebar.right.pane.tab", key: "compact-region" }, function PaneEntry(paneProps) {
                  return h(ArchivePane, Object.assign({ ctx }, paneProps));
                });
              })
            );
          } catch (error) {
          }
          var openArchive = function(sessionId, start, end) {
            var sidebar = ctx.get("sidebarRight");
            if (!active || sidebar === void 0 || typeof sidebar.openResource !== "function") return false;
            sidebar.openResource(archiveAddress(sessionId, start, end));
            return true;
          };
          window.__compactRegionOpenArchive = openArchive;
          disposals.push(() => {
            if (window.__compactRegionOpenArchive === openArchive) delete window.__compactRegionOpenArchive;
          });
          try {
            var Bridge = createBridge(selection, hiding, { React, ReactDOM, h, uiText, useUiRevision });
            disposals.push(
              ctx.slots.inject("conversation.input.dock", function() {
                return ctx.slots.register({ name: "conversation.input.dock", id: "compact-region-controls", order: 1e3 }, Bridge);
              })
            );
          } catch (error) {
          }
          return function() {
            active = false;
            bootController.abort();
            try {
              if (settingsDispose !== null) settingsDispose();
            } catch (error) {
            }
            try {
              selection.dispose();
            } catch (error) {
            }
            try {
              hiding.dispose();
            } catch (error) {
            }
            try {
              if (cardStyle !== null) cardStyle.remove();
            } catch (error) {
            }
            for (var i = 0; i < disposals.length; i += 1) {
              try {
                if (typeof disposals[i] === "function") disposals[i]();
              } catch (error) {
              }
            }
          };
        }
      };
    }
  });
})();
