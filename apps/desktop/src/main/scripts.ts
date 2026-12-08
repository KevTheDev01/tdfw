import { scriptMatches, scriptMeta, type InstalledScript } from '@app/shared'

export function wrapScript(script: InstalledScript): string {
  const prefix = JSON.stringify(`tdfw-script:${script.key}:`)
  const info = JSON.stringify({ script: { name: script.name, version: script.version ?? '' }, scriptHandler: 'TDFW', version: '1' })
  return `(function () {
const __prefix = ${prefix};
const GM_info = ${info};
const unsafeWindow = window;
function GM_getValue(name, fallback) { try { const raw = localStorage.getItem(__prefix + name); return raw === null ? fallback : JSON.parse(raw); } catch (error) { return fallback; } }
function GM_setValue(name, value) { try { localStorage.setItem(__prefix + name, JSON.stringify(value)); } catch (error) { console.warn('[TDFW]', error); } }
function GM_deleteValue(name) { try { localStorage.removeItem(__prefix + name); } catch (error) { console.warn('[TDFW]', error); } }
function GM_listValues() { const out = []; for (let i = 0; i < localStorage.length; i += 1) { const key = localStorage.key(i); if (key && key.startsWith(__prefix)) out.push(key.slice(__prefix.length)); } return out; }
function GM_addStyle(css) { const style = document.createElement('style'); style.textContent = css; (document.head || document.documentElement).appendChild(style); return style; }
function GM_setClipboard(text) { if (navigator.clipboard) navigator.clipboard.writeText(String(text)).catch(function () {}); }
const GM = { info: GM_info, getValue: async (n, f) => GM_getValue(n, f), setValue: async (n, v) => GM_setValue(n, v), deleteValue: async (n) => GM_deleteValue(n), listValues: async () => GM_listValues(), addStyle: GM_addStyle, setClipboard: GM_setClipboard };
try {
${script.code}
} catch (error) { console.error('[TDFW script ' + GM_info.script.name + ']', error); }
})();`
}

export function scriptsFor(scripts: InstalledScript[], url: string, phase: 'ready' | 'idle'): InstalledScript[] {
  return scripts.filter(
    (script) => script.on && (phase === 'idle' ? script.runAt === 'document-idle' : script.runAt !== 'document-idle') && scriptMatches(script.matches, url)
  )
}

export function installable(
  code: string,
  extra: { key: string; workshopId: number | null; fallbackName: string; now: number }
): InstalledScript | string {
  const meta = scriptMeta(code)
  if (meta.matches.length === 0) return 'The script needs an @match or @include line for torn.com.'
  if (!meta.matches.every((pattern) => /torn\.com/i.test(pattern))) return 'TDFW only runs scripts on torn.com pages. Remove matches for other sites.'
  return {
    key: extra.key,
    workshopId: extra.workshopId,
    name: (meta.name ?? extra.fallbackName).slice(0, 80),
    version: meta.version ? meta.version.slice(0, 20) : null,
    code,
    matches: meta.matches.slice(0, 30),
    runAt: meta.runAt,
    on: true,
    installedAt: extra.now
  }
}
