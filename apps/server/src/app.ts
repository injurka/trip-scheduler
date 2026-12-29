import { swaggerUI } from '@hono/swagger-ui'
import { trpcServer } from '@hono/trpc-server'
import { Hono } from 'hono'
import { serveStatic } from 'hono/bun'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { createOpenApiFetchHandler, generateOpenApiDocument } from 'trpc-to-openapi'
import { Logger } from '~/lib/logger'
import { authController } from './api/auth.controller'
import { calendarController } from './api/calendar.controller'
import { imageController } from './api/image.controller'
import { llmController } from './api/llm.controller'
import { obsidianController } from './api/obsidian.controller'
import {
  abortMultipartUploadController,
  completeMultipartUploadController,
  initiateMultipartUploadController,
  uploadChunkController,
  uploadFileController,
} from './api/upload.controller'
import { createContext } from './lib/trpc'
import { adminController } from './modules/admin/controller'
import { loadGeoIp } from './modules/telemetry/geoip'
import { createTelemetryController } from './modules/telemetry/ingest'
import { observeHttp } from './modules/telemetry/request'
import { appRouter } from './router'
import { httpRequestCounter, httpRequestDurationHistogram, register } from './services/metrics.service'

const logger = new Logger()

class Server {
  private app: Hono

  private allowedOrigins = [
    'http://localhost:1420', // Vite dev server для веб-разработки
    'http://localhost:4173', // Vite preview
    'http://trip-scheduler.ru', // Production-домен
    'https://trip-scheduler.ru', // Production-домен с https
    'http://tauri.localhost', // Tauri Android
    'https://tauri.localhost', // Tauri iOS/macOS
    'tauri://localhost', // Tauri Windows/Linux
    ...(process.env.ADMIN_URL ? [process.env.ADMIN_URL] : []),
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
  ]

  constructor() {
    this.app = new Hono()

    this.initializeMiddlewares()
    this.initializeRoutes()
    this.initializeStaticFileRoutes()
    this.initializeErrorHandlers()
  }

  public getApp() {
    return this.app
  }

  private initializeMiddlewares() {
    const geoIp = loadGeoIp(logger)
    if (geoIp)
      this.app.use('*', geoIp)

    // Middleware для метрик Prometheus
    this.app.use('*', async (c, next) => {
      const start = performance.now()
      try {
        await next()
      }
      finally {
        const durationMs = performance.now() - start
        const path = observeHttp(c, durationMs)
        const method = /^(?:GET|HEAD|POST|OPTIONS|PUT|PATCH|DELETE)$/.test(c.req.method) ? c.req.method : 'OTHER'

        if (path !== '/metrics') {
          httpRequestDurationHistogram.observe(
            { method, path, status_code: c.res.status },
            durationMs / 1000,
          )
          httpRequestCounter.inc({
            method,
            path,
            status_code: c.res.status,
          })
        }
      }
    })

    // Middleware для CORS
    this.app.use(
      '*',
      cors({
        origin: (origin) => {
          if (!origin || this.allowedOrigins.includes(origin)) {
            return origin
          }
          return null
        },
        credentials: true,
        allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      }),
    )

    logger.log('Middlewares initialized')
  }

  private initializeRoutes() {
    // Эндпоинты для Docker Healthcheck
    this.app.get('/health', (c) => {
      c.header('X-Trip-Scheduler-Release', process.env.TRIP_SCHEDULER_RELEASE || 'dev')
      c.header('Cache-Control', 'no-store')
      return c.text('OK')
    })
    this.app.get('/ping', c => c.text('pong'))

    // Определение API маршрутов
    const apiRoutes = new Hono()
      .route('/admin', adminController)
      .route('/telemetry', createTelemetryController())
      .post('/upload', uploadFileController)
      .post('/upload/multipart/initiate', initiateMultipartUploadController)
      .put('/upload/multipart/chunk', uploadChunkController)
      .post('/upload/multipart/complete', completeMultipartUploadController)
      .post('/upload/multipart/abort', abortMultipartUploadController)
      .route('/auth', authController)
      .route('/llm', llmController)
      .route('/obsidian', obsidianController)
      .route('/calendar', calendarController)
      .route('/trips', calendarController)

    this.app.route('/api', apiRoutes)
    this.app.route('/image', imageController)

    // Маршрут для tRPC
    this.app.use(
      '/trpc/*',
      trpcServer({
        router: appRouter,
        createContext,
        onError: ({ error, path }) => {
          if (error.code === 'UNAUTHORIZED') {
            return
          }

          if (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST')
            return

          console.error(`tRPC Error on ${path}:`, error.message)
        },
      }),
    )

    // REST-обработчик для OpenAPI (Swagger) endpoints
    this.app.all('/*', async (c, next) => {
      if (c.req.path.startsWith('/static/')
        || c.req.path === '/metrics'
        || c.req.path === '/openapi.json'
        || c.req.path === '/docs') {
        return next()
      }

      const rawUrl = c.req.url.replace(/^(https?:\/\/[^/]+)\/api\/rest\//, '$1/')
      const safeUrl = rawUrl.startsWith('http') ? rawUrl : `http://localhost${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`
      const safeReq = new Request(safeUrl, c.req.raw)

      try {
        const res = await createOpenApiFetchHandler({
          endpoint: '/',
          router: appRouter,
          createContext: () => createContext({}, c),
          req: safeReq,
          onError: () => { },
        })

        if (!res || res.status === 404) {
          return next()
        }

        return res
      }
      catch (err) {
        console.error('OpenAPI fetch handler error:', err)
        return next()
      }
    })

    // Маршрут для метрик
    this.app.get('/metrics', async (c) => {
      c.header('Content-Type', register.contentType)
      return c.body(await register.metrics())
    })

    // 1. Генерируем документ
    const openApiDocument = generateOpenApiDocument(appRouter, {
      title: 'tRPC OpenAPI',
      version: '1.0.0',
      baseUrl: `${import.meta.env.API_URL}`,
    })

    // 2. Отдаем JSON спецификации
    this.app.get('/openapi.json', c => c.json(openApiDocument))

    // 3. Рендерим Swagger UI
    this.app.get('/docs', swaggerUI({ url: '/openapi.json' }))

    logger.log('Routes initialized')
  }

  private initializeStaticFileRoutes() {
    this.app.use('/static/*', serveStatic({ root: './' }))
    logger.log('Static file routes initialized')
  }

  private initializeErrorHandlers() {
    // Обработчик 404
    this.app.notFound(c => c.json({ error: 'Not Found' }, 404))

    // Глобальный обработчик ошибок
    this.app.onError((error, c) => {
      if (error instanceof HTTPException) {
        return c.json({ error: error.message, message: error.message }, error.status)
      }
      console.error('Application error:', error)
      return c.json(
        {
          error: 'Internal Server Error',
          message: process.env.NODE_ENV === 'development'
            ? error.message
            : 'Something went wrong',
        },
        500,
      )
    })

    logger.log('Error handlers initialized')
  }
}

const server = new Server()

export default server
