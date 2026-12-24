import { protectedProcedure, publicProcedure } from '~/lib/trpc'
import {
  GeoCatalogStatusSchema,
  GeoPlaceGetByIdsInputSchema,
  GeoPlaceRefSchema,
  GeoPlaceSearchInputSchema,
  GeoPlaceSearchResultSchema,
  GeoResolutionResultSchema,
  ResolveCityInputSchema,
} from './geo.schemas'
import { geoService } from './geo.service'

import { calculateRoadRoute, roadRouteInput } from './osrm'
import { getRoadCache, putRoadCache } from './road-cache'
import { readRoadCache, writeRoadCache } from './road-cache.schemas'

export const geoProcedures = {
  readRoadCache: protectedProcedure.input(readRoadCache).mutation(({ input, ctx }) => getRoadCache(ctx.user.id, input)),
  writeRoadCache: protectedProcedure.input(writeRoadCache).mutation(({ input, ctx }) => putRoadCache(ctx.user.id, input)),

  roadRoute: protectedProcedure
    .input(roadRouteInput)
    .mutation(({ input, signal }) => calculateRoadRoute(input, signal)),

  catalogStatus: publicProcedure
    .meta({
      openapi: {
        method: 'GET',
        path: '/geo/catalog/status',
        tags: ['Geo catalog'],
        summary: 'Получить состояние справочника мест',
      },
    })
    .output(GeoCatalogStatusSchema)
    .query(() => geoService.getCatalogStatus()),

  searchPlaces: publicProcedure
    .meta({
      openapi: {
        method: 'GET',
        path: '/geo/places/search',
        tags: ['Geo catalog'],
        summary: 'Поиск мест по справочнику',
      },
    })
    .input(GeoPlaceSearchInputSchema)
    .output(GeoPlaceSearchResultSchema.array())
    .query(({ input }) => geoService.search(input)),

  resolveCity: publicProcedure
    .meta({
      openapi: {
        method: 'POST',
        path: '/geo/places/resolve',
        tags: ['Geo catalog'],
        summary: 'Точное разрешение старой подписи города',
      },
    })
    .input(ResolveCityInputSchema)
    .output(GeoResolutionResultSchema)
    .mutation(({ input }) => geoService.resolveExact(input)),

  getPlacesByIds: publicProcedure
    .meta({
      openapi: {
        method: 'POST',
        path: '/geo/places/by-ids',
        tags: ['Geo catalog'],
        summary: 'Получить места по ID',
      },
    })
    .input(GeoPlaceGetByIdsInputSchema)
    .output(GeoPlaceRefSchema.array())
    .mutation(({ input }) => geoService.getByIds(input)),
}
