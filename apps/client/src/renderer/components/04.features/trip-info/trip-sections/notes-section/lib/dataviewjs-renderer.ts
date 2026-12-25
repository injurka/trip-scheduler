import type { Node as ProseMirrorNode } from '@milkdown/kit/prose/model'
import type { NodeView } from '@milkdown/kit/prose/view'
import type { TripNote } from '~/shared/services/api/model/types'
import scrollbarStyles from '~/assets/scss/scrollbar.css?inline'
import outputStyles from './dataviewjs-output.css?inline'
import { parseMarkdownChecklistTasks } from './markdown-checklist'

const MESSAGE_CHANNEL = 'trip-scheduler-dataviewjs'
const MAX_FRAME_HEIGHT = 520
const FRAME_THEME_PROPERTIES = [
  '--font-base',
  '--r-xs',
  '--bg-tertiary-color',
  '--fg-primary-color',
  '--fg-secondary-color',
  '--fg-tertiary-color',
  '--fg-accent-color',
  '--fg-success-color',
  '--fg-error-color',
  '--border-secondary-color',
  'color-scheme',
]

function readFrameTheme(): Record<string, string> {
  const styles = getComputedStyle(document.documentElement)

  return Object.fromEntries(FRAME_THEME_PROPERTIES.map(name => [name, styles.getPropertyValue(name).trim()]))
}

export interface DataviewJsRendererOptions {
  getNotes: () => TripNote[]
  currentNoteId: string
  readonly: () => boolean
  selectNote: (id: string) => void
  toggleTask: (payload: { noteId: string, lineIndex: number }) => void
}

interface DataviewPageFile {
  noteId: string
  name: string
  path: string
  folder: string
  link: string
  tags: string[]
  tasks: Array<{
    noteId: string
    noteTitle: string
    lineIndex: number
    indent: number
    parentLineIndex: number | null
    text: string
    completed: boolean
    file: { name: string, path: string, link: string }
  }>
}

interface DataviewPage {
  file: DataviewPageFile
  [key: string]: unknown
}

function buildPages(notes: TripNote[]): DataviewPage[] {
  const byId = new Map(notes.map(note => [note.id, note]))

  function pathFor(note: TripNote): string {
    const parts = [note.title.replace(/\.md$/i, '')]
    let parent = note.parentId ? byId.get(note.parentId) : undefined
    const visited = new Set<string>()

    while (parent && !visited.has(parent.id)) {
      visited.add(parent.id)
      parts.unshift(parent.title.replace(/\.md$/i, ''))
      parent = parent.parentId ? byId.get(parent.parentId) : undefined
    }

    return parts.join('/')
  }

  return notes
    .filter(note => note.type === 'markdown')
    .map((note) => {
      const fullPath = pathFor(note)
      const segments = fullPath.split('/')
      const name = segments.pop() ?? note.title
      const folder = segments.join('/')
      const path = `${fullPath}.md`
      const fileLink = `[[${path}|${name}]]`
      const tasks = parseMarkdownChecklistTasks(note).map(task => ({
        noteId: task.noteId,
        noteTitle: task.noteTitle,
        lineIndex: task.lineIndex,
        indent: task.indent,
        parentLineIndex: task.parentLineIndex,
        text: task.text,
        completed: task.completed,
        file: { name, path, link: fileLink },
      }))
      const tags = [...new Set((note.content ?? '').match(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu)?.map(tag => tag.trim().replace(/^#/, '')) ?? [])]
      const file: DataviewPageFile = {
        noteId: note.id,
        name,
        path,
        folder,
        link: fileLink,
        tags,
        tasks,
      }

      return {
        file,
        tags,
      }
    })
}

function serializeForScript(value: unknown): string {
  return (JSON.stringify(value) ?? 'null')
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function createSandboxDocument(
  code: string,
  pages: DataviewPage[],
  currentNoteId: string,
  token: string,
  readonly: boolean,
  theme: Record<string, string>,
): string {
  const script = `(() => {
    const token = ${serializeForScript(token)};
    const payload = ${serializeForScript({ pages, currentNoteId, readonly })};
    const applyTheme = theme => {
      for (const [name, value] of Object.entries(theme))
        document.documentElement.style.setProperty(name, value);
    };
    applyTheme(${serializeForScript(theme)});
    window.addEventListener('message', event => {
      if (event.source === window.parent && event.data?.channel === '${MESSAGE_CHANNEL}' &&
        event.data.token === token && event.data.type === 'theme')
        applyTheme(event.data.theme);
    });
    const root = document.getElementById('output');
    const status = document.getElementById('status');
    const send = (message) => window.parent.postMessage({ channel: '${MESSAGE_CHANNEL}', token, ...message }, '*');
    let lastHeight = 0;
    new ResizeObserver(() => {
      const height = Math.min(${MAX_FRAME_HEIGHT}, Math.ceil(document.body.getBoundingClientRect().height));
      if (height === lastHeight) return;
      lastHeight = height;
      send({ type: 'height', height });
    }).observe(document.body);

    const asArray = (items) => {
      const values = Array.from(items || []);
      return new Proxy(values, {
        get(target, property) {
          if (property === 'where' || property === 'filter')
            return predicate => asArray(target.filter(predicate));
          if (property === 'map')
            return mapper => asArray(target.map(mapper));
          if (property === 'flatMap')
            return mapper => asArray(target.flatMap(mapper));
          if (property === 'sort') {
            return (selector, reverse = false) => {
              const sorted = [...target];
              sorted.sort((a, b) => {
                const left = typeof selector === 'function' ? selector(a) : a;
                const right = typeof selector === 'function' ? selector(b) : b;
                if (left < right) return reverse ? 1 : -1;
                if (left > right) return reverse ? -1 : 1;
                return 0;
              });
              return asArray(sorted);
            };
          }
          if (property === 'array')
            return () => [...target];
          if (property === 'first')
            return () => target[0];
          if (property === 'last')
            return () => target[target.length - 1];
          if (property === 'file')
            return asArray(target.map(item => item?.file).filter(Boolean));
          if (property === 'tasks')
            return asArray(target.flatMap(item => Array.from(item?.tasks || [])));
          if (property === 'length')
            return target.length;
          if (typeof property === 'string' && target.length && property in Object(target[0]))
            return asArray(target.map(item => item?.[property]));
          const result = Reflect.get(target, property, target);
          return typeof result === 'function' ? result.bind(target) : result;
        },
      });
    };

    const pages = payload.pages.map(page => ({
      ...page,
      file: { ...page.file, tasks: asArray(page.file.tasks), tags: asArray(page.file.tags) },
      tags: asArray(page.tags),
    }));
    const current = pages.find(page => page.file.noteId === payload.currentNoteId);
    const sourcePages = (source) => {
      const query = String(source || '').trim();
      if (!query) return asArray(pages);
      const folder = /^"([\\s\\S]+)"$/.exec(query)?.[1] || /^'([\\s\\S]+)'$/.exec(query)?.[1];
      if (folder)
        return asArray(pages.filter(page => page.file.folder === folder || page.file.folder.startsWith(folder + '/')));
      if (query.startsWith('#')) {
        const wanted = query.slice(1).toLowerCase();
        return asArray(pages.filter(page => page.file.tags.some(tag => tag.toLowerCase() === wanted)));
      }
      return asArray([]);
    };

    const appendInline = (parent, input) => {
      const text = String(input ?? '');
      const tokenPattern = /<progress\\b[^>]*><\\/progress>|\\[([^\\]]+)\\]\\(([^\\s)]+)\\)|\\*\\*([\\s\\S]+?)\\*\\*|__([\\s\\S]+?)__|~~([\\s\\S]+?)~~|\\*([^*\\n]+?)\\*|_([^_\\n]+?)_|(?<!!)\\[\\[([^\\[\\]|\\r\\n]+)(?:\\|([^\\[\\]\\r\\n]*))?\\]\\]|\\x60(?<code>[^\\x60\\r\\n]+)\\x60/gi;
      let cursor = 0;
      let match;
      while ((match = tokenPattern.exec(text)) !== null) {
        if (match.index > cursor) parent.append(document.createTextNode(text.slice(cursor, match.index)));
        if (match[1] !== undefined) {
          let href = null;
          try {
            const url = new URL(match[2], document.baseURI);
            if (['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) href = url.href;
          }
          catch {}
          if (href) {
            const link = document.createElement('a');
            link.href = href;
            link.rel = 'noopener noreferrer';
            link.className = 'dataview-link';
            appendInline(link, match[1]);
            parent.append(link);
          }
          else {
            appendInline(parent, match[1]);
          }
        }
        else if (match[3] !== undefined || match[4] !== undefined) {
          const strong = document.createElement('strong');
          appendInline(strong, match[3] ?? match[4]);
          parent.append(strong);
        }
        else if (match[5] !== undefined) {
          const deleted = document.createElement('del');
          appendInline(deleted, match[5]);
          parent.append(deleted);
        }
        else if (match[6] !== undefined || match[7] !== undefined) {
          const emphasis = document.createElement('em');
          appendInline(emphasis, match[6] ?? match[7]);
          parent.append(emphasis);
        }
        else if (match[8] !== undefined) {
          const path = match[8].trim().split('#')[0].replace(/\\.md$/i, '');
          const name = path.split('/').pop();
          const label = match[9]?.trim() || name || match[8].slice(1);
          const matches = pages.filter(({ file }) => file.name === name &&
            (path === name || ('/' + path + '.md').endsWith('/' + file.path)));
          if (matches.length === 1) {
            const link = document.createElement('a');
            link.className = 'dataview-link';
            link.href = '#note-' + matches[0].file.noteId;
            link.textContent = label;
            link.addEventListener('click', event => {
              event.preventDefault();
              send({ type: 'select-note', noteId: matches[0].file.noteId });
            });
            parent.append(link);
          }
          else parent.append(document.createTextNode(label));
        }
        else if (match.groups.code !== undefined) {
          const code = document.createElement('code');
          code.textContent = match.groups.code;
          parent.append(code);
        }
        else {
          const progressMatch = /\\bvalue\\s*=\\s*["']?([0-9.]+)/i.exec(match[0]);
          const maxMatch = /\\bmax\\s*=\\s*["']?([0-9.]+)/i.exec(match[0]);
          const progress = document.createElement('progress');
          progress.value = Number(progressMatch?.[1] ?? 0);
          progress.max = Math.max(1, Number(maxMatch?.[1] ?? 1));
          parent.append(progress);
        }
        cursor = tokenPattern.lastIndex;
      }
      if (cursor < text.length) parent.append(document.createTextNode(text.slice(cursor)));
    };

    const renderElement = (tag, text) => {
      const allowed = new Set(['p', 'span', 'div', 'strong', 'b', 'em', 'i', 'code', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
      const element = document.createElement(allowed.has(String(tag).toLowerCase()) ? String(tag).toLowerCase() : 'span');
      appendInline(element, text);
      root.append(element);
      return element;
    };

    const taskList = (input, groupByFile = true) => {
      const selectedTasks = Array.from(input || []);
      const taskId = task => task.noteId + ':' + task.lineIndex;
      const included = new Map();
      for (const selectedTask of selectedTasks) {
        let task = selectedTask;
        const sourceTasks = payload.pages.find(page => page.file.noteId === selectedTask.noteId)?.file.tasks || [];
        while (task) {
          included.set(taskId(task), task);
          if (task.parentLineIndex == null) break;
          task = sourceTasks.find(candidate => candidate.lineIndex === task.parentLineIndex);
        }
      }
      const tasks = Array.from(included.values());
      const groups = new Map();
      for (const task of tasks) {
        const key = groupByFile ? task.file?.path || task.noteId : '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(task);
      }
      for (const [key, group] of groups) {
        if (groupByFile && group.length) {
          const heading = document.createElement('h5');
          heading.className = 'task-group-title';
          heading.textContent = group[0].file?.name || group[0].noteTitle || key;
          root.append(heading);
        }
        const sortedGroup = [...group].sort((a, b) => a.lineIndex - b.lineIndex);
        const nodes = new Map(sortedGroup.map(task => [taskId(task), { task, children: [] }]));
        const roots = [];
        for (const task of sortedGroup) {
          const node = nodes.get(taskId(task));
          const parent = task.parentLineIndex == null ? null : nodes.get(task.noteId + ':' + task.parentLineIndex);
          if (parent) parent.children.push(node);
          else roots.push(node);
        }
        const list = document.createElement('ul');
        list.className = 'task-list';
        const appendTaskNodes = (target, taskNodes) => {
          for (const node of taskNodes) {
            const task = node.task;
            const item = document.createElement('li');
            const row = document.createElement('div');
            row.className = 'task-row';
            const label = document.createElement('span');
            appendInline(label, task.text);
            if (payload.readonly) {
              const status = document.createElement('span');
              status.setAttribute('role', 'img');
              status.setAttribute('aria-label', task.completed ? 'Выполнено' : 'Не выполнено');
              status.className = task.completed ? 'task-marker complete' : 'task-marker';
              row.append(status);
            }
            else {
              const checkbox = document.createElement('input');
              checkbox.type = 'checkbox';
              checkbox.className = 'task-marker';
              checkbox.setAttribute('aria-label', label.textContent);
              checkbox.checked = Boolean(task.completed);
              checkbox.addEventListener('change', () => send({
                type: 'toggle-task',
                noteId: task.noteId,
                lineIndex: task.lineIndex,
              }));
              row.append(checkbox);
            }
            row.append(label);
            item.append(row);
            if (node.children.length) {
              const nested = document.createElement('ul');
              nested.className = 'task-list task-list-nested';
              appendTaskNodes(nested, node.children);
              item.append(nested);
            }
            target.append(item);
          }
        };
        appendTaskNodes(list, roots);
        root.append(list);
      }
    };

    const renderList = (input) => {
      const list = document.createElement('ul');
      for (const value of Array.from(input || [])) {
        const item = document.createElement('li');
        appendInline(item, value?.file?.link || value?.file?.name || value?.text || value);
        list.append(item);
      }
      root.append(list);
    };

    const dv = {
      current: () => current,
      pages: source => sourcePages(source),
      page: path => pages.find(page => page.file.path === path || page.file.name === path || page.file.path.replace(/\\.md$/i, '') === path),
      paragraph: text => renderElement('p', text),
      span: text => renderElement('span', text),
      el: (tag, text) => renderElement(tag, text),
      header: (level, text) => renderElement('h' + Math.max(1, Math.min(6, Number(level) || 1)), text),
      list: values => renderList(values),
      taskList,
      array: values => asArray(values),
      fileLink: path => ({ path: String(path), display: String(path) }),
      table: (headers, rows) => {
        const table = document.createElement('table');
        const head = document.createElement('thead');
        const headerRow = document.createElement('tr');
        for (const header of headers || []) {
          const cell = document.createElement('th');
          appendInline(cell, header);
          headerRow.append(cell);
        }
        head.append(headerRow);
        table.append(head);
        const body = document.createElement('tbody');
        for (const row of rows || []) {
          const rowElement = document.createElement('tr');
          for (const value of row || []) {
            const cell = document.createElement('td');
            appendInline(cell, value?.file?.link || value?.file?.name || value);
            rowElement.append(cell);
          }
          body.append(rowElement);
        }
        table.append(body);
        root.append(table);
      },
    };

    const showError = error => {
      status?.remove();
      root.className = 'error';
      root.textContent = 'Ошибка DataviewJS: ' + (error?.message || String(error));
    };

    try {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      const execute = new AsyncFunction('dv', ${serializeForScript(`"use strict";\n${code}`)});
      Promise.resolve(execute(dv)).then(() => {
        status?.remove();
        if (!root.childNodes.length) root.textContent = 'DataviewJS выполнен без вывода.';
      }).catch(showError);
    }
    catch (error) {
      showError(error);
    }
  })();`

  const csp = 'default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'; font-src \'none\'; frame-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\''

  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${scrollbarStyles}\n${outputStyles}</style></head><body><div id="status">Запуск DataviewJS…</div><div id="output"></div><script>${script}</script></body></html>`
}

export function createDataviewJsNodeView(node: ProseMirrorNode, options: DataviewJsRendererOptions): NodeView {
  const dom = document.createElement('div')
  dom.className = 'milkdown-dataviewjs-block'

  const details = document.createElement('details')
  details.className = 'dataviewjs-source'
  const summary = document.createElement('summary')
  summary.textContent = 'DataviewJS · исходный код'
  details.append(summary)

  const pre = document.createElement('pre')
  const contentDOM = document.createElement('code')
  pre.append(contentDOM)
  details.append(pre)
  dom.append(details)

  const frame = document.createElement('iframe')
  frame.className = 'dataviewjs-output'
  frame.title = 'Результат DataviewJS'
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.height = '56'
  dom.prepend(frame)

  let token = crypto.randomUUID()
  let currentCode = node.textContent

  const render = () => {
    const pages = buildPages(options.getNotes())
    token = crypto.randomUUID()
    frame.srcdoc = createSandboxDocument(
      currentCode,
      pages,
      options.currentNoteId,
      token,
      options.readonly(),
      readFrameTheme(),
    )
  }

  const syncTheme = () => frame.contentWindow?.postMessage({
    channel: MESSAGE_CHANNEL,
    token,
    type: 'theme',
    theme: readFrameTheme(),
  }, '*')
  const themeObserver = new MutationObserver(syncTheme)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] })
  frame.addEventListener('load', syncTheme)

  function selectNote(id: unknown) {
    if (typeof id === 'string' && options.getNotes().some(note => note.type === 'markdown' && note.id === id))
      options.selectNote(id)
  }

  function resizeFrame(value: unknown) {
    const height = Number(value)

    if (Number.isFinite(height))
      frame.height = String(Math.min(MAX_FRAME_HEIGHT, Math.max(48, height)))
  }

  const handleMessage = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow || !event.data || event.data.channel !== MESSAGE_CHANNEL || event.data.token !== token)
      return

    if (event.data.type === 'height') {
      resizeFrame(event.data.height)
    }
    else if (event.data.type === 'select-note') {
      selectNote(event.data.noteId)
    }
    else if (event.data.type === 'toggle-task' && typeof event.data.noteId === 'string' && Number.isInteger(event.data.lineIndex)) {
      options.toggleTask({ noteId: event.data.noteId, lineIndex: event.data.lineIndex })
    }
  }

  const handleRefresh = () => render()
  window.addEventListener('message', handleMessage)
  dom.addEventListener('dataviewjs-refresh', handleRefresh)
  render()

  return {
    dom,
    contentDOM,
    update: (updatedNode) => {
      if (updatedNode.type.name !== 'code_block' || String(updatedNode.attrs.language || '').toLowerCase() !== 'dataviewjs')
        return false

      if (updatedNode.textContent !== currentCode) {
        currentCode = updatedNode.textContent
        render()
      }

      return true
    },
    ignoreMutation: mutation => mutation.target !== contentDOM && !contentDOM.contains(mutation.target),
    destroy: () => {
      window.removeEventListener('message', handleMessage)
      dom.removeEventListener('dataviewjs-refresh', handleRefresh)
      frame.removeEventListener('load', syncTheme)
      themeObserver.disconnect()
    },
  }
}
