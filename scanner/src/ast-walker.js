// AstWalker — parses JS/JSX/TS/TSX source files in a repo and emits a
// SourceMap of UI elements + route definitions.
//
// V1 scope per PRD §"Scanner V1":
//   - React + Next.js (App Router + Pages Router)
//   - JSX element extraction with role/accessibleName/testId/text inference
//   - Route extraction (Next.js file-based)
//   - parentRegion tracking (header / main / nav / footer / aside / section)
// Out of scope V1:
//   - React Router programmatic route extraction (V1.5)
//   - Redux/Zustand state inference
//   - Hooks/HOCs deeper than 2 levels
//
// Returns: { elements: Element[], routes: Route[] }

import { readFile } from 'node:fs/promises'
import { sep } from 'node:path'
import { parse } from '@babel/parser'
import traverseModule from '@babel/traverse'
import fastGlob from 'fast-glob'

/** @typedef {import('@babel/types').JSXAttribute} JSXAttribute */
/** @typedef {import('@babel/types').JSXElement} JSXElement */
/** @typedef {import('@babel/traverse').NodePath} NodePath */

/** @typedef {{ name: string, value: string | boolean | null | undefined, dynamic?: boolean }} AttrValue */

/**
 * @typedef {Object} Element
 * @property {string} role
 * @property {string} [accessibleName]
 * @property {string} [testId]
 * @property {string} [visibleText]
 * @property {string} [parentRegion]
 * @property {string} sourceFile
 * @property {number} line
 */

/**
 * @typedef {Object} Route
 * @property {string} path
 * @property {string} sourceFile
 * @property {'next-app' | 'next-pages'} kind
 */

// Babel emits its main as { default: traverse } when imported via ESM.
const traverse =
  /** @type {typeof traverseModule} */
  // `traverseModule` is the CJS/ESM interop boundary for @babel/traverse; the
  // runtime shape is `{ default: fn }` under ESM but `fn` under CJS.
  (/** @type {any} */ (traverseModule).default ?? traverseModule)

const SOURCE_GLOBS = ['**/*.{js,jsx,ts,tsx}']
const SOURCE_IGNORE = [
  '**/node_modules/**',
  '**/dist/**',
  '**/.next/**',
  '**/.turbo/**',
  '**/coverage/**',
  '**/build/**',
  '**/*.test.{js,jsx,ts,tsx}',
  '**/*.spec.{js,jsx,ts,tsx}',
]

/** @type {Record<string, string>} */
const TAG_TO_ROLE = {
  button: 'button',
  a: 'link',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  nav: 'navigation',
  header: 'banner',
  footer: 'contentinfo',
  main: 'main',
  aside: 'complementary',
  article: 'article',
  section: 'region',
  ul: 'list',
  ol: 'list',
  li: 'listitem',
  table: 'table',
  img: 'img',
  form: 'form',
}

const REGION_TAGS = new Set(['header', 'main', 'nav', 'footer', 'aside', 'section'])

/**
 * @param {JSXAttribute} attr
 * @returns {string}
 */
function attrName(attr) {
  const n = attr.name
  return n.type === 'JSXIdentifier' ? n.name : n.name.name
}

/**
 * @param {AttrValue[]} attrs
 * @returns {string}
 */
function getInputRole(attrs) {
  const type = attrs.find((a) => a.name === 'type')?.value
  if (type === 'submit' || type === 'button' || type === 'reset') return 'button'
  if (type === 'checkbox' || type === 'radio') return type
  if (type === 'search') return 'searchbox'
  return 'textbox'
}

/**
 * @param {string} tagName
 * @param {AttrValue[]} attrs
 * @returns {string | null}
 */
function effectiveRole(tagName, attrs) {
  const explicit = attrs.find((a) => a.name === 'role')?.value
  if (typeof explicit === 'string') return explicit
  if (tagName === 'input') return getInputRole(attrs)
  return TAG_TO_ROLE[tagName] ?? null
}

/**
 * @param {JSXAttribute} attr
 * @returns {AttrValue}
 */
function attrToValue(attr) {
  if (!attr.value) return { name: attrName(attr), value: true }
  // value is a StringLiteral or JSXExpressionContainer
  if (attr.value.type === 'StringLiteral') {
    return { name: attrName(attr), value: attr.value.value }
  }
  if (attr.value.type === 'JSXExpressionContainer') {
    const expr = attr.value.expression
    if (expr.type === 'StringLiteral') return { name: attrName(attr), value: expr.value }
    if (expr.type === 'TemplateLiteral' && expr.quasis.length === 1) {
      return { name: attrName(attr), value: expr.quasis[0].value.cooked }
    }
    // Unknown expression — record as a non-static value so the scanner can
    // surface "selector is dynamic" warnings later.
    return { name: attrName(attr), value: null, dynamic: true }
  }
  return { name: attrName(attr), value: null }
}

/**
 * @param {JSXElement} jsx
 * @returns {string}
 */
function extractInnerText(jsx) {
  // Concatenate static string-ish children. Skip dynamic expressions for V1.
  const parts = []
  for (const child of jsx.children ?? []) {
    if (child.type === 'JSXText') {
      const t = child.value.trim()
      if (t) parts.push(t)
    } else if (child.type === 'JSXExpressionContainer') {
      if (child.expression.type === 'StringLiteral') {
        parts.push(child.expression.value)
      } else if (
        child.expression.type === 'TemplateLiteral' &&
        child.expression.quasis.length === 1
      ) {
        parts.push((child.expression.quasis[0].value.cooked ?? '').trim())
      }
      // Other dynamic expressions are ignored for V1.
    }
  }
  return parts.join(' ').trim()
}

/**
 * @param {NodePath | null} path
 * @returns {string | null}
 */
function findParentRegion(path) {
  if (!path) return null
  let cur = path.parentPath
  while (cur) {
    if (cur.isJSXElement()) {
      const name = cur.node.openingElement?.name
      if (name?.type === 'JSXIdentifier' && REGION_TAGS.has(name.name)) {
        return name.name
      }
    }
    cur = cur.parentPath
  }
  return null
}

/**
 * Extract UI elements from a single source file's content.
 *
 * @param {string} code
 * @param {string} sourceFile  relative path, attached to each element for blame
 * @returns {Element[]}
 */
export function extractElementsFromSource(code, sourceFile) {
  let ast
  try {
    ast = parse(code, {
      sourceType: 'module',
      allowImportExportEverywhere: true,
      plugins: ['jsx', 'typescript'],
    })
  } catch {
    // Files with syntax errors are skipped silently — they are pre-existing
    // problems in the user's repo, not our concern.
    return []
  }

  /** @type {Element[]} */
  const elements = []
  traverse(ast, {
    JSXOpeningElement(path) {
      const name = path.node.name
      if (name.type !== 'JSXIdentifier') return // skip component elements like <Login />
      const tag = name.name
      const isLowercase = tag[0] === tag[0].toLowerCase()
      if (!isLowercase) return // React components are user-defined; ignore here

      const attrs = path.node.attributes
        .filter((a) => a.type === 'JSXAttribute')
        .map((a) => attrToValue(/** @type {JSXAttribute} */ (a)))
      const attrMap = Object.fromEntries(
        attrs.filter((a) => a.value != null).map((a) => [a.name, a.value]),
      )

      const role = effectiveRole(tag, attrs)
      if (!role) return // not an a11y-relevant element

      const testId = typeof attrMap['data-testid'] === 'string' ? attrMap['data-testid'] : undefined
      const ariaLabel =
        typeof attrMap['aria-label'] === 'string' ? attrMap['aria-label'] : undefined
      const jsxElement = /** @type {JSXElement} */ (path.parentPath?.node)
      const innerText = extractInnerText(jsxElement)

      /** @type {string | undefined} */
      let accessibleName
      if (ariaLabel) {
        accessibleName = ariaLabel
      } else if (
        tag === 'button' ||
        tag === 'a' ||
        tag === 'h1' ||
        tag === 'h2' ||
        tag === 'h3' ||
        tag === 'h4' ||
        tag === 'h5' ||
        tag === 'h6'
      ) {
        accessibleName = innerText || undefined
      } else if (tag === 'input') {
        const inputValue = typeof attrMap.value === 'string' ? attrMap.value : undefined
        const placeholder =
          typeof attrMap.placeholder === 'string' ? attrMap.placeholder : undefined
        accessibleName = inputValue || placeholder || undefined
      }

      const parentRegion = findParentRegion(path.parentPath)

      elements.push({
        role,
        ...(accessibleName ? { accessibleName } : {}),
        ...(testId ? { testId } : {}),
        ...(innerText && innerText !== accessibleName ? { visibleText: innerText } : {}),
        ...(parentRegion ? { parentRegion } : {}),
        sourceFile,
        line: path.node.loc?.start.line ?? 0,
      })
    },
  })

  return elements
}

/**
 * Discover Next.js routes from app/ and pages/ directories.
 *
 * @param {string} _repoPath
 * @param {string[]} files  list of source-file paths relative to repoPath
 * @returns {Route[]}
 */
function extractNextRoutes(_repoPath, files) {
  /** @type {Route[]} */
  const routes = []
  for (const f of files) {
    const norm = f.replaceAll(sep, '/')
    // Next.js App Router: app/<route>/page.{js,jsx,ts,tsx}
    let m = norm.match(/^app\/(.+?)\/page\.(jsx|tsx|js|ts)$/)
    if (m) {
      const segments = m[1].split('/')
      const filtered = segments.filter((s) => !s.startsWith('('))
      routes.push({
        path: `/${filtered.join('/')}`.replace(/\/+$/, '') || '/',
        sourceFile: f,
        kind: 'next-app',
      })
      continue
    }
    if (
      norm === 'app/page.jsx' ||
      norm === 'app/page.tsx' ||
      norm === 'app/page.js' ||
      norm === 'app/page.ts'
    ) {
      routes.push({ path: '/', sourceFile: f, kind: 'next-app' })
      continue
    }
    // Next.js Pages Router: pages/<route>.{js,jsx,ts,tsx}
    m = norm.match(/^pages\/(.+)\.(jsx|tsx|js|ts)$/)
    if (m) {
      const routePath = m[1] === 'index' ? '/' : `/${m[1].replace(/\/index$/, '')}`
      if (m[1] === 'api' || m[1].startsWith('api/')) continue // skip API routes
      routes.push({ path: routePath, sourceFile: f, kind: 'next-pages' })
    }
  }
  return routes
}

/**
 * Walk a repo and return a SourceMap.
 *
 * @param {string} repoPath
 * @returns {Promise<{ elements: Element[], routes: Route[] }>}
 */
export async function walkRepo(repoPath) {
  const files = await fastGlob(SOURCE_GLOBS, {
    cwd: repoPath,
    ignore: SOURCE_IGNORE,
    onlyFiles: true,
    followSymbolicLinks: false,
  })

  /** @type {Element[]} */
  const elements = []
  for (const file of files) {
    const code = await readFile(`${repoPath}/${file}`, 'utf-8')
    const fileElements = extractElementsFromSource(code, file)
    elements.push(...fileElements)
  }

  const routes = extractNextRoutes(repoPath, files)

  return { elements, routes }
}
