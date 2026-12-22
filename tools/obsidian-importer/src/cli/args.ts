import type { CliOptions } from '../types'
import process from 'node:process'
import { colors } from '../config/colors'
import { DEFAULT_AIHUBMIX_MODEL } from '../config/constants'

export function printHelp(): void {
  console.log(`
${colors.bright}${colors.cyan}Obsidian ➔ Trip Scheduler Import Tool (Advanced)${colors.reset}

${colors.bright}ИСПОЛЬЗОВАНИЕ:${colors.reset}
  bun run import:obsidian [опции]
  bun run tools/obsidian-importer/src/run.ts [опции]

${colors.bright}ОПЦИИ:${colors.reset}
  -d, --dir <path>          Путь к папке путешествия в Obsidian Vault
  -u, --api-url <url>       Базовый URL бэкенда (по умолч.: https://trip-scheduler-api.limited-dissolve.ru)
  -e, --email <email>       Email для авторизации (или задайте в .env / server .env)
  -p, --password <pass>     Пароль для авторизации
  -s, --start-date <YYYY-MM-DD> Дата начала путешествия (по умолч.: текущая дата)
  -c, --config <path>       Путь к кастомному файлу конфигурации (по умолч.: importer.config.json)
  --llm                     Использовать LLM для умной генерации активностей
  --no-llm                  Использовать встроенный парсер таймлайна без LLM
  -m, --model <name>        Модель для AIHubMix/OpenAI (по умолч.: из config / ${DEFAULT_AIHUBMIX_MODEL})
  --check-metro             Проверить метро по живому справочнику API без записи поездки
  --prepare                 Подготовить план импорта (LLM, геокодинг, полное расписание) без записи в Trip Scheduler
  --apply                   Загрузить подготовленный план (--plan <path>) в Trip Scheduler без повторных LLM и геокода
  --plan <path>             Путь к файлу плана импорта (по умолч.: .cache/plans/<slug>.plan.json)
  --dry-run                 Режим предпросмотра без отправки запросов в базу (с отчётом по геокоду)
  --cache-stats             Показать размеры и число записей файлов кеша
  --plain                   Обычный CLI без OpenTUI
  --clear-cache [kind]      Очистить кеш: geocode | llm | images | all (по умолч.: all)
  --report <path>           Сохранить JSON-отчёт импорта (создано/обновлено/ошибки/статистика)
  -v, --validate            Режим валидации хранилища (диагностика структуры, предупреждения, упущенные данные)
  --status <status>         Статус поездки: planned | draft | completed (по умолч.: draft)
  --visibility <vis>        Видимость: private | public (по умолч.: private)
  --trip-id <id>            UUID существующего путешествия для синхронизации/дополнения
  --city-mapping <path>     JSON manifest проверенных соответствий подписей городов и place IDs
  --overwrite-days          Полностью удалить старые дни и активности существующей поездки перед импортом
  --no-images               Не загружать медиа-файлы и фото на сервер
  --no-documents            Не загружать личные документы на сервер
  --no-geo                  Отключить геокодирование адресов в OpenLayers координаты
  -y, --yes                 Не задавать интерактивных вопросов (non-interactive mode)
  -h, --help                Показать эту справку
`)
}

export function parseCliArgs(args = process.argv.slice(2)): CliOptions {
  const options: CliOptions = {
    apiUrl: process.env.API_URL || 'https://trip-scheduler-api.limited-dissolve.ru',
    email: process.env.ADMIN_EMAIL || process.env.USER_EMAIL,
    password: process.env.ADMIN_PASSWORD || process.env.USER_PASSWORD,
    useLlm: true,
    llmModel: undefined,
    dryRun: false,
    visibility: 'private',
    status: 'draft',
    uploadImages: true,
    geocode: true,
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    const readValue = (): string => {
      const value = args[++i]
      if (!value || value.startsWith('-'))
        throw new Error(`Для опции ${arg} требуется значение`)
      return value
    }
    if (arg === '-h' || arg === '--help') {
      printHelp()
      process.exit(0)
    }
    else if (arg === '--plain') {
      options.plain = true
    }
    else if (arg === '-d' || arg === '--dir') {
      options.dir = readValue()
    }
    else if (arg === '-u' || arg === '--api-url') {
      options.apiUrl = readValue()
    }
    else if (arg === '-e' || arg === '--email') {
      options.email = readValue()
    }
    else if (arg === '-p' || arg === '--password') {
      options.password = readValue()
    }
    else if (arg === '-s' || arg === '--start-date') {
      options.startDate = readValue()
    }
    else if (arg === '--llm') {
      options.useLlm = true
    }
    else if (arg === '--no-llm') {
      options.useLlm = false
    }
    else if (arg === '-m' || arg === '--model') {
      options.llmModel = readValue()
    }
    else if (arg === '--check-metro') {
      options.checkMetro = true
    }
    else if (arg === '--dry-run') {
      options.dryRun = true
    }
    else if (arg === '--prepare') {
      options.prepare = true
    }
    else if (arg === '--apply') {
      options.apply = true
    }
    else if (arg === '--plan') {
      options.planPath = readValue()
    }
    else if (arg === '--cache-stats') {
      options.cacheStats = true
    }
    else if (arg === '--clear-cache' || arg.startsWith('--clear-cache=')) {
      const kinds = ['geocode', 'llm', 'images', 'all'] as const
      let value: string | undefined
      if (arg.includes('=')) {
        value = arg.slice(arg.indexOf('=') + 1)
      }
      else {
        const next = args[i + 1]
        if (next && !next.startsWith('-')) {
          value = next
          i++
        }
      }
      if (value === undefined) {
        options.clearCache = 'all'
      }
      else if ((kinds as readonly string[]).includes(value)) {
        options.clearCache = value as 'geocode' | 'llm' | 'images' | 'all'
      }
      else {
        throw new Error(`Недопустимый кеш для --clear-cache: ${value}. Используйте geocode | llm | images | all.`)
      }
    }
    else if (arg === '--report') {
      options.reportPath = readValue()
    }
    else if (arg === '--status') {
      const s = readValue()
      if ((s === 'draft' || s === 'planned' || s === 'completed'))
        options.status = s
      else
        throw new Error(`Недопустимый статус: ${s}`)
    }
    else if (arg === '--visibility') {
      const v = readValue()
      if ((v === 'private' || v === 'public'))
        options.visibility = v
      else
        throw new Error(`Недопустимая видимость: ${v}`)
    }
    else if (arg === '--trip-id') {
      options.tripId = readValue()
    }
    else if (arg === '--city-mapping') {
      options.cityMappingPath = readValue()
    }
    else if (arg === '--overwrite-days') {
      options.daysOverwrite = true
    }
    else if (arg === '--no-images') {
      options.uploadImages = false
    }
    else if (arg === '--no-documents' || arg === '--no-docs') {
      options.importDocuments = false
    }
    else if (arg === '--documents' || arg === '--docs') {
      options.importDocuments = true
    }
    else if (arg === '--no-geo') {
      options.geocode = false
    }
    else if (arg === '-c' || arg === '--config') {
      options.configPath = readValue()
    }
    else if (arg === '-y' || arg === '--yes') {
      options.nonInteractive = true
    }
    else if (arg === '-v' || arg === '--validate') {
      options.validate = true
    }
    else {
      throw new Error(`Неизвестная опция: ${arg}. Используйте --help для списка опций.`)
    }
  }

  return options
}
