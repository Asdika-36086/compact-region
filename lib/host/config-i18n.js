import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'

/**
 * 插件配置。`language` 存的是语言包 id，也就是语言包目录里那个文件去掉
 * `.json` 后的名字（`English.json` → `English`，`中文.json` → `中文`）。
 * 现在是空转的：设置面板能选能存，但摘要还没读它。
 */
export const Config = z.object({
  language: z
    .string()
    .default('en')
    .description('摘要语言：取语言包目录里某个文件名，不含 .json。默认 en。'),
})

/** 代码里的默认配置。它同时是 config.default.json 的内容和读取失败的兜底。 */
export const DEFAULT_CONFIG = { language: 'en' }

/** 用户语言包目录：DSH 主目录下的 compact-region/langs。 */
function languageDirectory() {
  return join(dshHome(), 'compact-region', 'langs')
}

/** 配置目录：和 langs 并列，一个放语言包，一个放当前值。 */
function configDirectory() {
  return join(dshHome(), 'compact-region')
}

function dshHome() {
  return process.env.DSH_HOME !== undefined && process.env.DSH_HOME.length > 0
    ? process.env.DSH_HOME
    : join(homedir(), '.dsh')
}

/**
 * 当前配置。文件不在就当没配过；文件坏了就回退默认值，并把原因带出去，
 * 免得用户对着一个「值不对但没人说」的面板发愁。
 */
export async function readConfig() {
  const file = join(configDirectory(), 'config.json')
  let raw
  try {
    raw = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { value: { ...DEFAULT_CONFIG }, source: 'default' }
    return { value: { ...DEFAULT_CONFIG }, source: 'default', problem: String(error?.message ?? error) }
  }
  try {
    const parsed = JSON.parse(raw)
    return { value: normalizeConfig(parsed), source: 'current' }
  } catch (error) {
    return { value: { ...DEFAULT_CONFIG }, source: 'default', problem: `config.json 解析失败：${String(error?.message ?? error)}` }
  }
}

function normalizeConfig(raw) {
  const language = raw !== null && typeof raw === 'object' && typeof raw.language === 'string' && raw.language.length > 0
    ? raw.language
    : DEFAULT_CONFIG.language
  return { language }
}

/**
 * 写入当前配置。先落 config.default.json（默认值，供重置与回退），
 * 再原子替换 config.json —— 中途断电也不会留下半截 JSON。
 */
export async function writeConfig(patch) {
  const dir = configDirectory()
  await mkdir(dir, { recursive: true })
  const current = await readConfig()
  const next = { ...current.value, ...patch }
  await writeFile(join(dir, 'config.default.json'), `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`, 'utf8')
  const temporary = join(dir, `config.json.${process.pid}.tmp`)
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  await rename(temporary, join(dir, 'config.json'))
  return { value: next, source: 'current' }
}

/**
 * 插件的正文文本：摘要指令和界面文案，都由语言包提供。
 * 这里只做两件事：把目录扫出来、把选中的那个包解析成一份完整文本。
 */

/** 随包发布的内置语言包，在 lib/langs 下，装完就有。 */
function builtinLanguageDirectory() {
  return fileURLToPath(new URL('../langs/', import.meta.url))
}

const PACK_TOP_KEYS = new Set(['schema', 'name', 'author', 'prompt', 'ui'])
const PACK_PROMPT_KEYS = new Set(['template', 'anchorStart', 'anchorEnd', 'failures'])

/**
 * 检查一个语言包是否合法。返回 undefined 表示没问题，否则返回一句人话。
 * 宁可在这里说清楚哪里不对，也不要让它悄悄回落成英文——那样的失败没人查得出来。
 */
function validatePack(parsed) {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return '内容不是一个 JSON 对象'
  const unknownTop = Object.keys(parsed).filter((key) => !PACK_TOP_KEYS.has(key))
  if (unknownTop.length > 0) return `顶层有不认识的字段：${unknownTop.join('、')}`
  if (parsed.schema !== 1) return `schema 必须是 1，现在是 ${JSON.stringify(parsed.schema)}`
  if (parsed.name !== undefined && (typeof parsed.name !== 'string' || parsed.name.length === 0)) {
    return 'name 必须是非空字符串'
  }
  const hasPrompt = parsed.prompt !== undefined
  const hasUi = parsed.ui !== undefined
  if (!hasPrompt && !hasUi) return '至少要写 prompt 或 ui 其中一段'
  if (hasPrompt) {
    const prompt = parsed.prompt
    if (prompt === null || typeof prompt !== 'object' || Array.isArray(prompt)) return 'prompt 必须是一个对象'
    const unknownPrompt = Object.keys(prompt).filter((key) => !PACK_PROMPT_KEYS.has(key))
    if (unknownPrompt.length > 0) {
      return `prompt 里有不认识的字段：${unknownPrompt.join('、')}（现在只支持 template、anchorStart、anchorEnd、failures）`
    }
    if (typeof prompt.template !== 'string' || prompt.template.length === 0) return 'prompt.template 必须是非空字符串'
    for (const key of ['anchorStart', 'anchorEnd', 'failures']) {
      if (prompt[key] !== undefined && typeof prompt[key] !== 'string') return `prompt.${key} 必须是字符串`
    }
  }
  if (hasUi) {
    const ui = parsed.ui
    if (ui === null || typeof ui !== 'object' || Array.isArray(ui)) return 'ui 必须是一个对象'
    for (const [key, value] of Object.entries(ui)) {
      if (typeof value !== 'string') return `ui.${key} 必须是字符串`
    }
  }
  return undefined
}

/** 读一个语言包文件：解析并校验，任何一步失败都返回 null。 */
async function readPack(directory, id) {
  try {
    const parsed = JSON.parse(await readFile(join(directory, `${id}.json`), 'utf8'))
    return validatePack(parsed) === undefined ? parsed : null
  } catch (error) {
    return null
  }
}

/** 扫一个目录，返回 id → { problem, name }。文件名就是 id，name 是包里的自称。 */
async function scanPackDirectory(directory) {
  const found = new Map()
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    return found
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (!entry.name.toLowerCase().endsWith('.json')) continue
    const id = entry.name.slice(0, -'.json'.length)
    if (id.length === 0) continue
    let problem
    let name
    try {
      const parsed = JSON.parse(await readFile(join(directory, entry.name), 'utf8'))
      if (parsed !== null && typeof parsed === 'object' && typeof parsed.name === 'string' && parsed.name.length > 0) {
        name = parsed.name
      }
      problem = validatePack(parsed)
    } catch (error) {
      problem = String(error?.message ?? error)
    }
    found.set(id, { problem, name })
  }
  return found
}

/**
 * 列出可选的语言包。内置包和用户目录并集，同名时用户目录优先 ——
 * 嫌内置的翻译不好，放一个自己的同名文件覆盖就行。
 */
export async function listLanguagePacks() {
  const dir = languageDirectory()
  try {
    await mkdir(dir, { recursive: true })
  } catch (error) {
    return { dir, packs: [], error: `无法创建目录：${String(error?.message ?? error)}` }
  }
  let user
  try {
    user = await scanPackDirectory(dir)
  } catch (error) {
    return { dir, packs: [], error: `无法读取目录：${String(error?.message ?? error)}` }
  }
  const builtin = await scanPackDirectory(builtinLanguageDirectory())
  const packs = []
  for (const id of new Set([...builtin.keys(), ...user.keys()])) {
    // 用户目录优先：同名文件覆盖内置的那份。
    const fromUser = user.has(id)
    const entry = fromUser ? user.get(id) : builtin.get(id)
    const pack = { id, file: `${id}.json`, source: fromUser ? 'user' : 'builtin' }
    if (entry?.name !== undefined) pack.name = entry.name
    if (entry?.problem !== undefined) pack.problem = entry.problem
    packs.push(pack)
  }
  packs.sort((a, b) => {
    // 能用的排前面，坏的沉底：下拉框一打开先看见可选的。
    const badA = a.problem === undefined ? 0 : 1
    const badB = b.problem === undefined ? 0 : 1
    if (badA !== badB) return badA - badB
    return a.id.localeCompare(b.id, 'zh')
  })
  return { dir, packs }
}

/**
 * 解析出真正要用的文本。三层覆盖，后一层压前一层：
 * 内置英文 → 内置目标语言 → 用户目录里的同名文件。
 * 缺哪一段就留上一层的，所以只翻了一半的包也能用。
 */
export async function resolvePack(language) {
  const directory = builtinLanguageDirectory()
  const fallback = (await readPack(directory, 'en')) ?? {}
  const base = {
    prompt: fallback.prompt ?? {},
    ui: fallback.ui ?? {},
  }
  const layer = async (pack) => {
    if (pack === null) return
    base.prompt = { ...base.prompt, ...(pack.prompt ?? {}) }
    base.ui = { ...base.ui, ...(pack.ui ?? {}) }
  }
  if (language !== 'en') await layer(await readPack(directory, language))
  await layer(await readPack(languageDirectory(), language))
  return base
}
