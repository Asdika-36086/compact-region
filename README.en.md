# compact-region

[![tests](https://github.com/Asdika-36086/compact-region/actions/workflows/test.yml/badge.svg)](https://github.com/Asdika-36086/compact-region/actions/workflows/test.yml)

English | [中文](README.md)

Pick a run of consecutive visible turns in a DSH conversation and condense them into one checkpoint card. Once applied, the card stays in the context, and the turns it replaced stay in the session log but no longer render as ordinary conversation or occupy the model's context.

## How to use

1. Open the conversation in DSH and make sure the session has a model selected.
2. Hover a normal turn and click **⤵ Compress** next to it to enter selection mode starting from that turn.
3. Click turns or checkpoint cards to choose the range. The range must be contiguous: clicking a turn beyond an edge includes everything in between. Click a chosen item again to drop it.
4. Click **Compress** in the panel. The plugin asks the session's model for a summary and shows an editable preview.
5. Review and edit the summary, then:
   - **Apply**: replace the chosen range with the checkpoint card;
   - **Regenerate**: ask for the summary again;
   - **Cancel**: discard this run and leave the conversation untouched.

Press `Esc` or click **Cancel** to leave selection mode. After applying, expand the card to read the summary; **View the conversation log** browses the replaced originals in the right-hand panel.

Each session keeps its own compaction UI and progress. Switching sessions does not interrupt requests; returning restores the selection, progress, errors, or edited preview. The main chat and a sidebar subagent can each show their own compaction UI. This state belongs to the open Web page and does not survive a reload, page close, or plugin unload.

## Selection rules

- Only consecutive visible turns of the current conversation can be selected, including both ordinary turns and checkpoint cards.
- A single ordinary turn is a valid selection; a single checkpoint card is not. To compress a checkpoint again, select it together with a neighbouring turn.
- A turn that is still running cannot be compressed; wait for it to finish.
- If content inside the selected range changes after the preview, Apply is rejected. Regenerate the summary, and review facts, file paths, commands, and open tasks before applying.

## Install and enable

This plugin ships as a DSH **bundle**: `dsh.bundle.patch` in `package.json` points at `cordis.patch.yml`, and `dsh.client` declares the Web client entry. Install it through DSH's plugin manager rather than copying files by hand.

Requirements:

- A DSH build that includes the plugin manager (the **Plugins** page in the sidebar) and supports Web client plugins;
- Developed and tested on DSH 0.3.x (verified on 0.3.0-rc.2), with a compatibility fallback for the older 0.2.x route authentication. If install reports an incompatible version, please open an issue with your DSH version.

### Option 1: install from the Web UI (recommended)

1. Open DSH and click **Plugins** in the left sidebar.
2. Enter either address in the install box:
   - the GitHub repository: `https://github.com/Asdika-36086/compact-region`
   - a local directory: clone or download the repository, then enter its absolute path, e.g. `D:\plugins\compact-region`
3. Confirm and wait for the dependency install to finish.
4. Check that `compact-region` is enabled in the plugin list.

If the compress button does not appear immediately, restart DSH once.

### Option 2: command line

Commands differ between DSH versions, so check your CLI first:

```sh
dsh plugin --help
```

If it lists `install`, run:

```sh
dsh plugin install https://github.com/Asdika-36086/compact-region
```

Otherwise use the Web UI above.

### Check that it loaded

Open any conversation and hover a normal turn; a **⤵ Compress** button should appear next to it. If it does not, first check whether the plugin is enabled on the Plugins page.

## Language

Every string the plugin shows, and the instruction it sends to the model, comes from a language pack. Chinese and English ship with it; switch on the **compact-region** card under Plugins.

To add one, put a JSON file in `<DSH home>/compact-region/langs/`. The file name without `.json` is the language's id and the name shown in the picker.

Copy the shape from [lib/langs/en.json](lib/langs/en.json): `prompt` is the instruction sent to the model, `ui` is the text on screen. Write only what you want to change; anything missing falls back to English. A file that does not fit the shape is marked unavailable in the picker, with the reason.

## Data and caveats

- Applying a checkpoint never deletes events from the session log. It appends a replacement checkpoint and keeps the chosen span out of later model context.
- To generate a summary the plugin sends the visible conversation up to the end of the chosen range, including relevant tool calls and results, to the model the session is using, with the summary instruction appended. Judge that against the privacy and data policy of the model service you use.
- The replaced originals remain available through the card's log entry.
- The hide layer works through client-side DOM styling, which can affect scroll height and paging. If a card's position or the scrolling looks wrong, reopen the conversation to check.
- Inactive older sessions can still be read for turns and archives; generating a summary and applying a checkpoint require a live session.

## Known limitations

- Selection works in whole visible turns / contiguous surface spans; there is no arbitrary message-level cutting.
- Hiding depends on the client render layer and does not alter the durable log itself.
- Summaries are model-generated and cannot be guaranteed complete or accurate. Review before applying, and edit or regenerate when needed.

## Development and testing

Use Node.js 22.19.0 or newer. From the plugin directory:

```sh
npm ci
npm run build
npm test
```

On Windows with DSH Desktop installed, `npm run test:web` tests the packed bundle in a temporary DSH Web profile. It verifies archives, stale-preview handling, and Apply with synthetic sessions and a fixed local summary. Actual browser interactions still require a check in an isolated session. See [Contributing](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
