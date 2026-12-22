import type { ImportPlanFileInfo } from '../lib/import-plan'
import type { ImportGeoPlace } from '../lib/transport'
import type { CliOptions, ParsedTripData } from '../types'
import { basename } from 'node:path'
import process from 'node:process'
import prompts from 'prompts'
import { colors } from '../config/colors'
import { AIHUBMIX_MODELS, DEFAULT_AIHUBMIX_MODEL } from '../config/constants'
import { getConfig } from '../config/loader'
import { plural } from '../lib/plural'
import { discoverObsidianTravelFolders, normalizeVaultPath } from '../parsers/vault'
import { review } from '../tui/review'
import { choose } from '../tui/select'

export async function promptForTargetDirectory(initialDir?: string): Promise<string> {
  let targetDir = initialDir

  if (!targetDir) {
    const discovered = discoverObsidianTravelFolders()

    if (discovered.length > 0) {
      const choices = discovered.map(p => ({
        title: basename(p).replace(/^--\s*/, ''),
        description: p,
        value: p,
      }))
      choices.push({ title: '📁 Ввести путь вручную...', description: 'Указать абсолютный путь', value: 'custom' })

      const resp = await choose({
        type: 'autocomplete',
        name: 'folder',
        message: 'Выберите папку путешествия из найденных в Obsidian Vault (начните вводить для поиска):',
        choices,
      })

      if (!resp.folder) {
        console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
        process.exit(0)
      }

      if (resp.folder === 'custom') {
        const customResp = await prompts({
          type: 'text',
          name: 'folder',
          message: 'Введите полный путь к папке путешествия:',
        })
        if (!customResp.folder) {
          console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
          process.exit(0)
        }
        targetDir = customResp.folder
      }
      else {
        targetDir = resp.folder
      }
    }
    else {
      const resp = await prompts({
        type: 'text',
        name: 'folder',
        message: 'Введите полный путь к папке путешествия в Obsidian:',
      })
      if (!resp.folder) {
        console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
        process.exit(0)
      }
      targetDir = resp.folder
    }
  }

  if (!targetDir) {
    console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
    process.exit(0)
  }

  return normalizeVaultPath(targetDir)
}

export async function promptForGeoCity(label: string, candidates: ImportGeoPlace[]): Promise<string | undefined> {
  if (candidates.length === 0)
    return undefined

  const response = await choose({
    type: 'select',
    name: 'placeId',
    message: `Выберите соответствие для «${label}» (ничего не будет записано до разрешения всех городов):`,
    choices: candidates.slice(0, 30).map(place => ({
      title: `${place.name} · ${place.countryName}`,
      description: [place.regionName, place.kind].filter(Boolean).join(' · '),
      value: place.id,
    })),
  })

  return response.placeId as string | undefined
}

export async function promptForExecutionMode(): Promise<'validate' | 'import' | 'prepare' | 'apply' | 'dry-run'> {
  const resp = await choose({
    type: 'select',
    name: 'mode',
    message: 'Выберите режим работы с хранилищем Obsidian:',
    choices: [
      {
        title: '🔍 Валидация и диагностика хранилища (проверка структуры, предупреждения и упущенные данные)',
        description: 'Глубокий аудит без записи в базу: проверка таймлайна, битых фото, метаданных и карт',
        value: 'validate',
      },
      {
        title: '🧩 Подготовить план импорта (LLM, геокодинг, полное расписание — без загрузки)',
        description: 'Собирает все дни, активности и медиа локально, показывает расписание и сохраняет план в .json',
        value: 'prepare',
      },
      {
        title: '🚀 Загрузить подготовленный план (.json) в Trip Scheduler',
        description: 'Применяет сохранённый план без повторных LLM и геокодинга',
        value: 'apply',
      },
      {
        title: '🚀 Полный импорт в Trip Scheduler',
        description: 'Подготовка плана и сразу загрузка в веб-платформу одним запуском',
        value: 'import',
      },
      {
        title: '📄 Быстрый предпросмотр структуры (Dry-run)',
        description: 'Краткая сводка распознанных модулей без глубокого аудита',
        value: 'dry-run',
      },
    ],
    initial: 0,
  })

  if (!resp.mode) {
    console.log(`\n${colors.yellow}Действие отменено.${colors.reset}\n`)
    process.exit(0)
  }

  return resp.mode
}

export async function promptForContinueToImport(defaultInitial: boolean = true): Promise<boolean> {
  const resp = await prompts({
    type: 'confirm',
    name: 'proceed',
    message: defaultInitial
      ? 'Хотите сразу перейти к импорту этих данных в Trip Scheduler?'
      : 'Обнаружены критические ошибки. Всё равно продолжить импорт?',
    initial: defaultInitial,
  })

  return !!resp.proceed
}

export async function promptForInteractiveOptions(
  cliOptions: CliOptions,
  tripData: ParsedTripData,
  options: { prepareOnly?: boolean } = {},
): Promise<{
  importTripMeta: boolean
  importDays: boolean
  importActivities: boolean
  importChecklists: boolean
  importNotes: boolean
  importSections: boolean
  importDocuments: boolean
  useLlm: boolean
  selectedModel: string
  cacheOnly?: boolean
  force?: Set<number>
  confirmed: boolean
}> {
  let decision: Awaited<ReturnType<typeof review>>
  let importTripMeta = cliOptions.importTripMeta ?? true
  let importDays = cliOptions.importDays ?? true
  let importActivities = cliOptions.importActivities ?? true
  let importChecklists = cliOptions.importChecklists ?? true
  let importNotes = cliOptions.importNotes ?? true
  let importSections = cliOptions.importSections ?? true
  let importDocuments = cliOptions.importDocuments ?? ((tripData.documents?.length || 0) > 0)
  let useLlm = cliOptions.useLlm
  let selectedModel = cliOptions.llmModel || DEFAULT_AIHUBMIX_MODEL

  if (!cliOptions.nonInteractive) {
    const checklistTasksCount = tripData.checklistContent.items?.length || 0
    const documentsCount = tripData.documents?.length || 0
    const documentFolders = [...new Set((tripData.documents || [])
      .map(doc => doc.folderPath.join(' / '))
      .filter((name): name is string => !!name))]
    const documentsTitle = documentsCount > 0
      ? `📁 Личные документы (${documentsCount} ${plural(documentsCount, 'файл', 'файла', 'файлов')}${documentFolders.length > 0 ? ` · ${documentFolders.join(', ')}` : ''})`
      : '📁 Личные документы (файлов нет)'

    const choices = [
      { title: `🚀 Основные данные путешествия («${tripData.title}»)`, compact: `Основные данные`, value: 'meta', selected: true },
      { title: `📅 Дни маршрута (${tripData.days.length} дн. с инфо-блоками day.meta)`, compact: `Дни маршрута · ${tripData.days.length}`, value: 'days', selected: true },
      { title: `🧩 Блоки активностей (расписание с таймлайном, локациями и галереями)`, compact: `Активности`, value: 'activities', selected: true },
      { title: `📋 Чек-листы и списки сборов (${checklistTasksCount} ${plural(checklistTasksCount, 'задача', 'задачи', 'задач')})`, compact: `Чек-листы · ${checklistTasksCount}`, value: 'checklists', selected: true },
      { title: `📝 Заметки и статьи (${tripData.sectionFolders.length} ${plural(tripData.sectionFolders.length, 'папка', 'папки', 'папок')}, ${tripData.rootNotes.length} ${plural(tripData.rootNotes.length, 'корневой файл', 'корневых файла', 'корневых файлов')})`, compact: `Заметки · ${tripData.sectionFolders.length} папок`, value: 'notes', selected: true },
      { title: `📑 Разделы-вкладки (Бронирования, Финансы, Чек-листы, Заметки, Воспоминания, Документы)`, compact: `Разделы`, value: 'sections', selected: true },
      { title: documentsTitle, compact: `Документы · ${documentsCount}`, value: 'documents', selected: documentsCount > 0 },
    ]

    const modulesResp = await choose({
      type: 'multiselect',
      name: 'modules',
      message: 'Выберите модули для импорта в Trip Scheduler:',
      choices,
      hint: '- Пробел для выбора/снятия, Enter для подтверждения',
      instructions: false,
    })

    if (!modulesResp.modules) {
      console.log(`${colors.yellow}Импорт отменен.${colors.reset}`)
      process.exit(0)
    }

    const selectedMods = modulesResp.modules as string[]
    importTripMeta = selectedMods.includes('meta')
    importDays = selectedMods.includes('days')
    importActivities = selectedMods.includes('activities')
    importChecklists = selectedMods.includes('checklists')
    importNotes = selectedMods.includes('notes')
    importSections = selectedMods.includes('sections')
    importDocuments = selectedMods.includes('documents')

    if (importActivities) {
      const modeResp = await choose({
        type: 'select',
        name: 'mode',
        message: 'Как генерировать блоки активностей внутри каждого дня?',
        choices: [
          {
            title: '🤖 Умный LLM (AIHubMix / OpenAI) — извлекает теги и детали расписания',
            description: 'Использует AI_HUBMIX_KEY / OPENAI_API_KEY; без ключа — встроенный парсер таймлайна',
            value: 'llm',
          },
          {
            title: '⚙️  Встроенный парсер таймлайна — мгновенно извлекает активности вида **10:00 - 12:00**',
            description: 'Без обращения к LLM (100% офлайн, парсинг markdown)',
            value: 'parser',
          },
        ],
        initial: 0,
      })

      if (!modeResp.mode) {
        console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
        process.exit(0)
      }

      useLlm = modeResp.mode === 'llm'

      if (useLlm && !cliOptions.llmModel) {
        const availableModels = getConfig().models || AIHUBMIX_MODELS
        const modelResp = await choose({
          type: 'select',
          name: 'model',
          message: 'Выберите модель AIHubMix / OpenAI для обработки:',
          choices: availableModels.map(m => ({ title: m.title, value: m.value })),
          initial: 0,
        })

        if (!modelResp.model) {
          console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
          process.exit(0)
        }

        if (modelResp.model === 'custom') {
          const customModelResp = await prompts({
            type: 'text',
            name: 'customModel',
            message: 'Введите идентификатор модели (например, gemini-3.8-flash, claude-haiku-5-5, gpt-6.2-sol):',
            initial: getConfig().defaultModel || DEFAULT_AIHUBMIX_MODEL,
          })
          if (!customModelResp.customModel) {
            console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
            process.exit(0)
          }
          selectedModel = customModelResp.customModel?.trim() || getConfig().defaultModel || DEFAULT_AIHUBMIX_MODEL
        }
        else if (modelResp.model) {
          selectedModel = modelResp.model
        }
      }
    }

    if (!cliOptions.dryRun) {
      decision = await review(tripData, choices.filter(c => selectedMods.includes(c.value)).map(c => c.compact.split(' · ')[0]), importActivities && useLlm ? selectedModel : undefined, !!options.prepareOnly)
      const confirmResp = decision
        ? { value: decision.confirmed }
        : await prompts({
            type: 'confirm',
            name: 'value',
            message: options.prepareOnly
              ? 'Подготовить план импорта и показать полное расписание? (загрузка — отдельным шагом)'
              : 'Начать создание и загрузку в Trip Scheduler?',
            initial: true,
          })

      if (!confirmResp.value) {
        console.log(`${colors.yellow}Импорт отменен пользователем.${colors.reset}`)
        process.exit(0)
      }
    }
  }

  return {
    importTripMeta,
    importDays,
    importActivities,
    importChecklists,
    importNotes,
    importSections,
    importDocuments,
    useLlm,
    selectedModel,
    confirmed: true,
    cacheOnly: decision?.cacheOnly,
    force: decision?.force,
  }
}

export async function promptForApplyPreparedPlan(planPath: string): Promise<boolean> {
  const resp = await prompts({
    type: 'confirm',
    name: 'apply',
    message: `План сохранён: ${planPath}. Загрузить его в Trip Scheduler сейчас? (нет — загрузка позже через --apply)`,
    initial: false,
  })

  return !!resp.apply
}

export async function promptForPlanFile(plans: ImportPlanFileInfo[]): Promise<string> {
  const choices: Array<{ title: string, value: string, description?: string }> = plans.map(plan => ({
    title: `${plan.title} · ${plan.days} дн. · ${plan.activities} акт.`,
    description: `создан ${plan.createdAt} — ${plan.path}`,
    value: plan.path,
  }))
  choices.push({
    title: '📁 Ввести путь к файлу плана вручную...',
    description: 'Указать путь к .plan.json',
    value: 'custom',
  })

  const resp = await choose({
    type: 'select',
    name: 'plan',
    message: 'Выберите подготовленный план импорта:',
    choices,
  })

  if (!resp.plan) {
    console.log(`\n${colors.yellow}Загрузка отменена.${colors.reset}\n`)
    process.exit(0)
  }

  if (resp.plan !== 'custom')
    return resp.plan as string

  const customResp = await prompts({
    type: 'text',
    name: 'path',
    message: 'Путь к файлу плана (.plan.json):',
  })
  if (!customResp.path) {
    console.log(`\n${colors.yellow}Загрузка отменена.${colors.reset}\n`)
    process.exit(0)
  }
  return String(customResp.path).trim()
}

export async function promptForTargetTrip(
  api: { getTrips: (tab?: 'my' | 'public') => Promise<Array<{ id: string, title: string, startDate?: string, endDate?: string, status?: string, cities?: string[], days?: unknown[] }>> },
  cliTripId?: string,
  vaultTripTitle?: string,
): Promise<{ tripId?: string, isNew: boolean, overwriteDays: boolean }> {
  if (cliTripId) {
    return { tripId: cliTripId, isNew: false, overwriteDays: false }
  }

  let userTrips: Array<{ id: string, title: string, startDate?: string, endDate?: string, status?: string, cities?: string[], days?: unknown[] }> = []
  try {
    userTrips = await api.getTrips('my')
  }
  catch {
    userTrips = []
  }

  if (!userTrips || userTrips.length === 0) {
    return { isNew: true, overwriteDays: false }
  }

  const choices: Array<{ title: string, value: string, description?: string }> = [
    {
      title: `✨ Создать новое путешествие («${vaultTripTitle || 'Новое'}»)`,
      value: 'new',
      description: 'Создать новую поездку в базе Trip Scheduler с нуля',
    },
  ]

  // If there's an existing trip with a matching or similar name, recommend it
  for (const t of userTrips) {
    const isMatching = vaultTripTitle && (t.title.toLowerCase().includes(vaultTripTitle.toLowerCase()) || vaultTripTitle.toLowerCase().includes(t.title.toLowerCase()))
    const descParts: string[] = []
    if (t.startDate)
      descParts.push(`с ${t.startDate}`)
    if (t.status)
      descParts.push(`статус: ${t.status}`)
    if (t.cities && t.cities.length > 0)
      descParts.push(t.cities.slice(0, 3).join(', '))
    if (Array.isArray(t.days) && t.days.length > 0)
      descParts.push(`${t.days.length} дн.`)

    choices.push({
      title: `${isMatching ? '🎯 (Совпадение) ' : '📌 '}${t.title}`,
      value: t.id,
      description: descParts.length > 0 ? descParts.join(' • ') : `ID: ${t.id}`,
    })
  }

  choices.push({
    title: '🔑 Ввести Trip ID вручную...',
    value: 'custom',
    description: 'Указать UUID существующего путешествия',
  })

  const selection = await choose({
    type: 'select',
    name: 'action',
    message: 'Куда импортировать данные?',
    choices,
    initial: 0,
  })

  if (!selection.action) {
    console.log(`${colors.yellow}Импорт отменен.${colors.reset}`)
    process.exit(0)
  }

  if (selection.action === 'new') {
    return { isNew: true, overwriteDays: false }
  }

  let chosenTripId = selection.action
  if (chosenTripId === 'custom') {
    const customResp = await prompts({
      type: 'text',
      name: 'id',
      message: 'Введите UUID существующего путешествия (Trip ID):',
      validate: (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()) ? true : 'Некорректный UUID формат',
    })
    if (!customResp.id) {
      console.log(`${colors.yellow}Импорт отменен.${colors.reset}`)
      process.exit(0)
    }
    chosenTripId = customResp.id.trim()
  }

  // Ask about days strategy
  const daysResp = await choose({
    type: 'select',
    name: 'strategy',
    message: 'Как поступить с днями маршрута в существующем путешествии?',
    choices: [
      {
        title: '🧹 Заменить дни полностью (удалить старые дни/активности и загрузить заново)',
        value: 'overwrite',
        description: 'Рекомендуется: гарантирует актуальность таймлайна без дубликатов',
      },
      {
        title: '🔄 Обновить/дополнить существующие дни по датам',
        value: 'sync',
        description: 'Сохранить существующие дни и накатить обновления',
      },
    ],
    initial: 0,
  })

  if (!daysResp.strategy) {
    console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
    process.exit(0)
  }

  let overwriteDays = daysResp.strategy === 'overwrite'

  if (overwriteDays) {
    const confirmOverwrite = await prompts({
      type: 'confirm',
      name: 'confirmed',
      message: '⚠️  Внимание! Старые дни и активности в этом путешествии будут безвозвратно удалены. Продолжить?',
      initial: true,
    })

    if (confirmOverwrite.confirmed === undefined) {
      console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
      process.exit(0)
    }

    if (!confirmOverwrite.confirmed) {
      overwriteDays = false
      console.log(`  ${colors.cyan}ℹ️ Переключено в режим дополнения (sync) без удаления старых дней.${colors.reset}`)
    }
  }

  return {
    tripId: chosenTripId,
    isNew: false,
    overwriteDays,
  }
}

export async function promptForCredentials(options: CliOptions): Promise<{ email: string, password: string }> {
  let email = options.email
  let password = options.password

  if (!email || !password) {
    console.log(`\n${colors.bright}🔐 Авторизация в Trip Scheduler API (${options.apiUrl}):${colors.reset}`)
    const authResp = await prompts([
      {
        type: email ? null : 'text',
        name: 'email',
        message: 'Email:',
        initial: 'dev@dev.dev',
      },
      {
        type: password ? null : 'password',
        name: 'password',
        message: 'Пароль:',
      },
    ])

    email = email || authResp.email
    password = password || authResp.password
  }

  if (!email || !password) {
    console.log(`\n${colors.yellow}Импорт отменен.${colors.reset}\n`)
    process.exit(0)
  }

  return { email, password }
}
