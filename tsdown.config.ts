/**
 * Standalone tsdown config for the dsh-session-notification external plugin — the
 * browser-half counterpart of the in-repo clientBundle preset, kept
 * self-contained so this package builds outside the dsh workspace.
 *
 * Emits two artifacts:
 *  - lib/index.js: the Node half (ESM) the host Loader mounts. Imports
 *    @deepseek-ai runtime packages (peer dependencies); everything else is
 *    type-only. dsh 0.2.1-alpha.1 removed the runtime invariant-plugin
 *    mechanism, so the former ./invariant companion is gone.
 *  - lib/client.js: the browser half (CJS closure bundle) served by the
 *    modules node half into window.__DSH_BOOT__ — a lazy module-table entry
 *    whose externals are exactly the platform seed modules, answered at
 *    runtime by the shell's loader (react family, cordis, zod,
 *    react-virtual, store, ui-slots, ui-primitives, dockkit) plus the
 *    documented runtime/client store exemption.
 *
 * CSS Modules are compiled by lightningcss inside the bundle: importing
 * `x.module.css` yields the hashed class map, and the css text auto-injects
 * a <style data-plugin="dsh-session-notification"> tag at factory execution (the loader
 * removes plugin-owned tags on unload).
 */
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, resolve as resolvePath } from 'node:path'
import type { UserConfig } from 'tsdown'
import { transform } from 'lightningcss'

const PLUGIN_ID = '@dingyi222666/dsh-session-notification'

/** The browser platform seed modules the shell shares into the frozen module
 *  table (0.2.1-rc.2 table: react family, cordis, zod, react-virtual, store,
 *  ui-slots, ui-primitives, ui-dockkit). `dsh-client-runtime/client` is
 *  deliberately NOT external: the table does not materialize it, and the
 *  plugin only imports its types (the store engine lives in
 *  dsh-client-store), so the bundle carries nothing from it at runtime. */
const PLATFORM_MODULES = [
  'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis',
  'zod', '@tanstack/react-virtual',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
] as const

const EXTERNALS: readonly string[] = [...PLATFORM_MODULES]

/** Virtual-id wrapper keeping module CSS away from tsdown's own css pipeline. */
const CSS_VIRTUAL_PREFIX = '\0dsh-css:'
const CSS_VIRTUAL_SUFFIX = '.mjs'

export default [
  {
    name: `${PLUGIN_ID}/node`,
    entry: ['src/index.ts'],
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: false,
    clean: false,
    // Harness packages and cordis stay external: the profile's hoisted store
    // answers them, so the tool registers against the SAME dsh-tools registry
    // the host mounted (a bundled copy would be a second, dead registry).
    // `yaml` is the plugin's own dependency and ships bundled.
    external: (id: string) => id === 'cordis' || id.startsWith('@deepseek-ai/'),
  },
  {
    name: `${PLUGIN_ID}/client`,
    entry: { client: 'src/client/index.ts' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    dts: false,
    sourcemap: true,
    clean: false,
    external: [...EXTERNALS],
    define: {
      'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
      'import.meta.env.MODE': JSON.stringify(process.env.NODE_ENV ?? 'production'),
      'import.meta.env': JSON.stringify({ MODE: process.env.NODE_ENV ?? 'production' }),
    },
    noExternal: (id: string) => (EXTERNALS.includes(id) ? undefined : true),
    plugins: [{
      name: 'dsh-css-modules-inline',
      resolveId(source: string, importer: string | undefined) {
        if (!source.endsWith('.module.css')) return null
        const abs = importer !== undefined ? resolvePath(dirname(importer), source) : source
        return CSS_VIRTUAL_PREFIX + abs + CSS_VIRTUAL_SUFFIX
      },
      async load(virtualId: string) {
        if (!virtualId.startsWith(CSS_VIRTUAL_PREFIX)) return null
        const fileId = virtualId.slice(CSS_VIRTUAL_PREFIX.length, -CSS_VIRTUAL_SUFFIX.length)
        // The virtual id otherwise hides the physical stylesheet from Rolldown's watch graph.
        this.addWatchFile(fileId)
        const source = await readFile(fileId)
        const { code, exports: cssExports } = transform({
          filename: fileId,
          code: source,
          cssModules: { pattern: '[hash]_[local]' },
          minify: true,
        })
        const classMap: Record<string, string> = {}
        for (const [local, exp] of Object.entries(cssExports ?? {})) classMap[local] = exp.name
        // One <style data-plugin> per module file. Refresh its text on every
        // evaluation: an HMR rebuild changes the hashed class names, and a
        // stale tag left by the previous build would otherwise make every
        // className in the new module resolve to no rules.
        return [
          `const css = ${JSON.stringify(code.toString())};`,
          `const tagId = ${JSON.stringify(`${PLUGIN_ID}/${basename(fileId)}`)};`,
          'if (typeof document !== \'undefined\') {',
          '  let tag = document.querySelector(\'style[data-plugin-css=\' + JSON.stringify(tagId) + \']\');',
          '  if (tag === null) {',
          '    tag = document.createElement(\'style\');',
          `    tag.dataset.plugin = ${JSON.stringify(PLUGIN_ID)};`,
          '    tag.dataset.pluginCss = tagId;',
          '    document.head.appendChild(tag);',
          '  }',
          '  if (tag.textContent !== css) tag.textContent = css;',
          '}',
          `export default ${JSON.stringify(classMap)};`,
        ].join('\n')
      },
    }],
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PLUGIN_ID)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
] satisfies UserConfig[]
