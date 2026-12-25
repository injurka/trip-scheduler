import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3'
import { getErrorMessage, isRecord } from '@injurka/type-utils'

class S3Service {
  private client: S3Client
  private bucket: string

  constructor() {
    this.bucket = process.env.S3_BUCKET || 'trip-scheduler-bucket'
    this.client = new S3Client({
      region: process.env.S3_REGION || 'default',
      endpoint: process.env.S3_ENDPOINT,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY || '',
        secretAccessKey: process.env.S3_SECRET_KEY || '',
      },
      forcePathStyle: true,
    })
  }

  async uploadFile(key: string, buffer: Uint8Array | Buffer, contentType?: string) {
    const startedAt = performance.now()
    const { $metadata } = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    )
    const elapsedMs = Math.round(performance.now() - startedAt)
    if (elapsedMs >= 10_000 || ($metadata.attempts ?? 1) > 1) {
      console.warn('[S3] Slow or retried PutObject', {
        scope: key.startsWith('dumps/') ? 'dump' : 'media',
        bytes: buffer.length,
        elapsedMs,
        attempts: $metadata.attempts,
        retryDelayMs: $metadata.totalRetryDelay,
      })
    }
  }

  async createMultipartUpload(key: string, contentType?: string): Promise<string> {
    const response = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType || 'application/octet-stream',
      }),
    )

    if (!response.UploadId)
      throw new Error('Не удалось инициализировать составную загрузку S3')

    return response.UploadId
  }

  async uploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    body: Uint8Array | Buffer,
  ): Promise<{ PartNumber: number, ETag: string }> {
    const response = await this.client.send(
      new UploadPartCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        PartNumber: partNumber,
        Body: body,
      }),
    )

    if (!response.ETag)
      throw new Error(`Не удалось загрузить часть #${partNumber}`)

    return {
      PartNumber: partNumber,
      ETag: response.ETag,
    }
  }

  async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: { PartNumber: number, ETag: string }[],
  ): Promise<void> {
    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: parts.sort((a, b) => a.PartNumber - b.PartNumber),
        },
      }),
    )
  }

  async abortMultipartUpload(key: string, uploadId: string): Promise<void> {
    try {
      await this.client.send(
        new AbortMultipartUploadCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
        }),
      )
    }
    catch (e) {
      console.error(`S3 AbortMultipartUpload Error for key ${key}:`, e)
      throw e
    }
  }

  async headObject(key: string): Promise<{ contentLength: number, contentType: string } | null> {
    try {
      const response = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      )
      return {
        contentLength: response.ContentLength || 0,
        contentType: response.ContentType || 'application/octet-stream',
      }
    }
    catch (error) {
      if (isMissingObject(error)) {
        return null
      }
      throw error
    }
  }

  async deleteFile(key: string) {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      )
    }
    catch (error) {
      console.error(`S3 Delete Error for key ${key}:`, error)
      throw error
    }
  }

  async deleteFiles(keys: string[]): Promise<void> {
    const validKeys = keys.filter(Boolean)
    if (validKeys.length === 0)
      return

    try {
      for (let i = 0; i < validKeys.length; i += 1000) {
        const chunk = validKeys.slice(i, i + 1000)
        const result = await this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: {
              Objects: chunk.map(Key => ({ Key })),
              Quiet: true,
            },
          }),
        )
        if (result.Errors?.length)
          throw new Error(`S3 failed to delete: ${result.Errors.map(error => error.Key).join(', ')}`)
      }
    }
    catch (error) {
      // Некоторые S3-совместимые хранилища (например, BunnyCDN Storage S3) не реализуют bulk-удаление (501 NotImplemented).
      // В таком случае удаляем файлы поштучно параллельными пачками.
      console.warn(`[S3] Пакетное удаление DeleteObjectsCommand не поддерживается хранилищем (${error instanceof Error ? error.name : getErrorMessage(error)}). Переключаемся на параллельное поштучное удаление DeleteObjectCommand...`)
      try {
        const CONCURRENCY = 25
        for (let i = 0; i < validKeys.length; i += CONCURRENCY) {
          const batch = validKeys.slice(i, i + CONCURRENCY)
          await Promise.all(
            batch.map(Key =>
              this.client.send(
                new DeleteObjectCommand({
                  Bucket: this.bucket,
                  Key,
                }),
              ),
            ),
          )
        }
      }
      catch (fallbackError) {
        console.error('S3 DeleteFiles fallback Error:', fallbackError)
        throw fallbackError
      }
    }
  }

  async deleteFolder(prefix: string): Promise<void> {
    try {
      const normalizedPrefix = prefix.endsWith('/') ? prefix : `${prefix}/`
      let continuationToken: string | undefined

      do {
        const listResponse = await this.client.send(
          new ListObjectsV2Command({
            Bucket: this.bucket,
            Prefix: normalizedPrefix,
            ContinuationToken: continuationToken,
          }),
        )

        const objects = listResponse.Contents || []
        if (objects.length > 0) {
          const keysToDelete = objects
            .map(obj => obj.Key)
            .filter((key): key is string => Boolean(key))

          if (keysToDelete.length > 0) {
            await this.deleteFiles(keysToDelete)
          }
        }

        continuationToken = listResponse.IsTruncated ? listResponse.NextContinuationToken : undefined
      } while (continuationToken)

      // Дополнительно удаляем префикс как объект, если S3 хранилище создало отдельный маркер каталога
      const rawPrefix = prefix.replace(/\/+$/, '')
      if (rawPrefix) {
        try {
          await this.client.send(
            new DeleteObjectCommand({
              Bucket: this.bucket,
              Key: rawPrefix,
            }),
          )
        }
        catch {
          // Игнорируем ошибку, если маркер не существует
        }
      }
    }
    catch (error) {
      console.error(`S3 DeleteFolder Error for prefix ${prefix}:`, error)
      throw error
    }
  }

  async getFile(key: string): Promise<{ buffer: Uint8Array, contentType: string } | null> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      )

      if (!response.Body)
        return null

      const byteArray = await response.Body.transformToByteArray()

      return {
        buffer: byteArray,
        contentType: response.ContentType || 'application/octet-stream',
      }
    }
    catch (error) {
      if (isMissingObject(error)) {
        return null
      }
      throw error
    }
  }

  async getObjectStream(
    key: string,
    range?: string,
  ): Promise<{
    stream: ReadableStream<Uint8Array>
    contentType: string
    contentLength?: number
    contentRange?: string
    status: 200 | 206
  } | null> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Range: range,
        }),
      )

      if (!response.Body)
        return null

      const isRange = !!range && (response.$metadata.httpStatusCode === 206 || !!response.ContentRange)

      const stream = response.Body.transformToWebStream()

      return {
        stream,
        contentType: response.ContentType || 'application/octet-stream',
        contentLength: response.ContentLength,
        contentRange: response.ContentRange,
        status: isRange ? 206 : 200,
      }
    }
    catch (error) {
      if (isMissingObject(error)) {
        return null
      }
      throw error
    }
  }

  async listDirectory(prefix: string) {
    try {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix.endsWith('/') ? prefix : `${prefix}/`,
        }),
      )
      return response.Contents || []
    }
    catch (error) {
      console.error(`S3 List Error for prefix ${prefix}:`, error)
      return []
    }
  }

  async checkConnection(): Promise<void> {
    await this.client.send(
      new HeadBucketCommand({ Bucket: this.bucket }),
    )
  }

  async listDumpFolders(prefix: string): Promise<string[]> {
    try {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix.endsWith('/') ? prefix : `${prefix}/`,
          Delimiter: '/',
        }),
      )
      return response.CommonPrefixes?.map(p => p.Prefix as string).filter(Boolean) || []
    }
    catch (error) {
      console.error(`S3 ListDumpFolders Error for prefix ${prefix}:`, error)
      return []
    }
  }

  async listFilesInFolder(prefix: string): Promise<string[]> {
    const keys: string[] = []
    let continuationToken: string | undefined

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      )
      keys.push(...(response.Contents ?? []).map(item => item.Key).filter((key): key is string => Boolean(key)))

      if (response.IsTruncated && !response.NextContinuationToken)
        throw new Error(`S3 returned a truncated listing without a continuation token for ${prefix}`)
      continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined
    } while (continuationToken)

    return keys
  }

  async getFileContent(key: string): Promise<string> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      )
      if (!response.Body)
        return ''

      return await response.Body.transformToString('utf-8')
    }
    catch (error) {
      if (isMissingObject(error)) {
        return ''
      }
      console.error(`S3 GetFileContent Error for key ${key}:`, error)
      throw error
    }
  }
}

export const s3Service = new S3Service()

function isMissingObject(error: unknown): boolean {
  if (!isRecord(error))
    return false
  return error.name === 'NoSuchKey' || error.name === 'NotFound'
    || (isRecord(error.$metadata) && error.$metadata.httpStatusCode === 404)
}
