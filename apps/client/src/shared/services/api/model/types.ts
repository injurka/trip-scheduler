import type { Activity, Day } from '~/shared/types/models/activity'
import type { SignInPayload, SignUpPayload, TokenPair, User } from '~/shared/types/models/auth'
import type { BlogListItems, BlogPost, CreateBlogPostInput, UpdateBlogPostInput } from '~/shared/types/models/blog'
import type { Comment, CreateCommentInput, UpdateCommentInput } from '~/shared/types/models/comment'
import type { Country, CreateDestinationReviewInput, DestinationReview } from '~/shared/types/models/destination-review'
import type { GeoCatalogStatus, GeoPlaceKind, GeoPlaceRef, GeoPlaceSearchResult, GeoResolutionResult } from '~/shared/types/models/geo-place'
import type { CreateMarkInput, GetMarksParams, Mark } from '~/shared/types/models/mark'
import type { CreateMemoryInput, Memory, MemoryProposal, UpdateMemoryInput } from '~/shared/types/models/memory'
import type { Place, PlaceTag } from '~/shared/types/models/place'
import type { CreatePostInput, ListPostsFilters, PostDetail, UpdatePostInput, WhitelistUser } from '~/shared/types/models/post'
import type { CreateTripInput, ImageMetadata, Plan, Trip, TripMedia, TripMediaPlacement, TripSection, TripSectionType, TripStatus, TripWeatherData, TripWithDays, UpdateTripInput } from '~/shared/types/models/trip'
import type { CreateHighlightInput, Highlight, UpdateHighlightInput } from '~/shared/types/models/user'
import type { RouterInput, RouterOutput } from '~/shared/types/trpc'

export type NoteType = 'folder' | 'markdown' | 'excalidraw'
export type DocumentAccess = 'public' | 'private'

export interface NoteImage {
  id: string
  sources: Record<string, string>
}

export interface TripNote {
  id: string
  tripId: string
  parentId: string | null
  type: NoteType
  title: string
  content: string | null
  color?: string | null
  order: number
  createdAt: string
  updatedAt: string
  images?: NoteImage[]
}

export interface NoteImageUsageRef {
  id: string
  title: string
  type: NoteType
}

export interface NoteImageUsage {
  variantDimensions?: Record<string, { width: number, height: number }>
  id: string
  width?: number | null
  height?: number | null
  sources: Record<string, string>
  usedIn: NoteImageUsageRef[]
}

export interface CreateNoteInput {
  tripId: string
  parentId: string | null
  type: NoteType
  title: string
  order: number
  color?: string | null
}

export interface UpdateNoteInput {
  id: string
  title?: string
  content?: string | null
  parentId?: string | null
  color?: string | null
  imageIds?: string[]
}

export interface ReorderNoteUpdate {
  id: string
  parentId: string | null
  order: number
}

export interface ReorderNotesInput {
  tripId: string
  updates: ReorderNoteUpdate[]
}

export interface INoteRepository {
  getByTripId: (tripId: string) => Promise<TripNote[]>
  create: (data: CreateNoteInput) => Promise<TripNote>
  update: (data: UpdateNoteInput) => Promise<TripNote>
  delete: (id: string) => Promise<void>
  reorder: (data: ReorderNotesInput) => Promise<void>
  getImagesUsage: (tripId: string) => Promise<NoteImageUsage[]>
}

export interface IPostRepository {
  describeMediaTimeline: (params: { groups: { id: number, count: number, frame: string }[] }) => Promise<{ groups: { id: number, title: string }[] }>
  list: (filters: ListPostsFilters) => Promise<{ items: PostDetail[], nextCursor?: string }>
  getById: (params: { id: string }) => Promise<PostDetail>
  create: (data: CreatePostInput) => Promise<PostDetail>
  update: (params: { id: string, data: Partial<UpdatePostInput> }) => Promise<PostDetail>
  delete: (params: { id: string }) => Promise<{ id: string }>
  toggleSave: (params: { postId: string }) => Promise<{ isSaved: boolean }>
  toggleLike: (params: { postId: string }) => Promise<{ isLiked: boolean }>
  getUniqueTags: (params: { query?: string }) => Promise<string[]>
  generateFromText: (params: { text: string }) => Promise<RouterOutput['post']['generateFromText']>
  deleteMedia: (params: { id: string }) => Promise<{ success: boolean }>
  updateMediaPrivacy: (params: { mediaId: string, isPrivate: boolean }) => Promise<{ success: boolean }>
  addWhitelistUser: (params: { postId: string, userId: string }) => Promise<{ success: boolean }>
  removeWhitelistUser: (params: { postId: string, userId: string }) => Promise<{ success: boolean }>
  getWhitelist: (params: { id: string }) => Promise<WhitelistUser[]>
}

export interface NotificationChannelDelivery {
  attempted: number
  accepted: number
  failed: number
  skipped: number
  errorCodes: string[]
}

export interface MemoryNotificationDelivery {
  web: NotificationChannelDelivery
  fcm: NotificationChannelDelivery
}

export interface INotificationRepository {
  checkTripSubscription: (tripId: string) => Promise<boolean>
  subscribeToTrip: (payload: { tripId: string, subscription: RouterInput['notification']['subscribeToTrip']['subscription'] }) => Promise<void>
  subscribeToTripWithPushToken: (payload: { tripId: string, token: string }) => Promise<void>
  registerPushToken: (token: string) => Promise<void>
  unregisterPushToken: (token: string) => Promise<void>
  unsubscribeFromTrip: (tripId: string) => Promise<void>
  sendMemoryUpdate: (payload: { tripId: string, dayId: string }) => Promise<MemoryNotificationDelivery>
}

export interface IMarksRepository {
  getMarks: (params: GetMarksParams) => Promise<Mark[]>
  createMark: (data: CreateMarkInput) => Promise<Mark>
}

export interface IPlacesRepository {
  getPlacesByCity: (city: string, filters?: { tags?: string[] }) => Promise<Place[]>
  getAvailableTags: (city: string) => Promise<PlaceTag[]>
}

export interface IGeoRepository {
  getCatalogStatus: () => Promise<GeoCatalogStatus>
  searchPlaces: (params: {
    query: string
    countryId?: string
    countryCode?: string
    kinds?: GeoPlaceKind[]
    locale?: 'ru' | 'en'
    limit?: number
  }) => Promise<GeoPlaceSearchResult[]>
  resolveCity: (params: { label: string, countryId?: string, countryCode?: string, regionName?: string, kinds?: GeoPlaceKind[] }) => Promise<GeoResolutionResult>
  getPlacesByIds: (ids: string[], locale?: 'ru' | 'en') => Promise<GeoPlaceRef[]>
}

export interface TripListFilters {
  tab?: 'my' | 'public'
  search?: string
  statuses?: TripStatus[]
  tags?: string[]
  cityIds?: string[]
  userIds?: string[]
}

export interface GeneratedBooking {
  type: 'flight' | 'hotel' | 'train' | 'attraction'
  title: string
  data: unknown
}

export interface GeneratedTransaction {
  title: string
  amount: number
  currency: string
  categorySuggestion?: string
  categoryId?: string | null
  date?: string
  notes?: string
  isSpontaneous?: boolean
}

export interface ChecklistMatchItemResult {
  itemId: string
  confidence: 'exact' | 'high' | 'possible'
  reason: string
  matchedSubtaskIds?: string[]
}

export interface ChecklistMatchResponse {
  placeInfo?: string
  summary: string
  matches: ChecklistMatchItemResult[]
}

export interface ILLMRepository {
  generateBookingFromData: (formData: FormData) => Promise<GeneratedBooking>
  generateFinancesFromData: (formData: FormData) => Promise<GeneratedTransaction[]>
  matchChecklistFromData: (formData: FormData) => Promise<ChecklistMatchResponse>
  transcribeChecklistVoice: (formData: FormData) => Promise<{ text: string }>
  transcribeMemoryVoice: (formData: FormData) => Promise<{ text: string }>
}

export type AiTripUserPinType = 'place' | 'hotel' | 'logistics'
export type AiTripPlaceCategory = 'attraction' | 'nature' | 'food' | 'culture' | 'relax'
export type AiTripHotelTier = 'budget' | 'comfort' | 'boutique'

export interface IAiTripUserPin {
  type: AiTripUserPinType
  title: string
  note?: string
}

export interface IAiTripConceptCity {
  name: string
  nights: number
  role: string
}

export interface IAiTripConceptPlace {
  id: string
  name: string
  city: string
  category: AiTripPlaceCategory
  whyVisit: string
  isUserPinned?: boolean
}

export interface IAiTripConceptHotel {
  id: string
  name: string
  city: string
  area: string
  pricePerNightRub: number
  tier: AiTripHotelTier
  whyStay: string
  isUserPinned?: boolean
}

export interface IAiTripConceptDayOutline {
  dayNumber: number
  city: string
  title: string
  highlights: string[]
}

export interface IAiTripConceptProposal {
  title: string
  summary: string
  estimatedBudgetRub: number
  cities: IAiTripConceptCity[]
  places: IAiTripConceptPlace[]
  hotels: IAiTripConceptHotel[]
  daysOutline: IAiTripConceptDayOutline[]
}

export interface IProposeAiTripConceptInput {
  country: string
  startDate: string
  days: number
  wishes?: string
  pinnedItems?: IAiTripUserPin[]
  previousConcept?: IAiTripConceptProposal
  excludedPlaceNames?: string[]
  refinementFeedback?: string
}

export interface IApprovedAiTripConcept {
  title: string
  summary: string
  estimatedBudgetRub?: number
  cities: IAiTripConceptCity[]
  selectedPlaces: Array<{
    name: string
    city: string
    category?: string
    whyVisit?: string
  }>
  excludedPlaces: string[]
  selectedHotels: Array<{
    name: string
    city: string
    area?: string
    pricePerNightRub?: number
    whyStay?: string
  }>
  daysOutline: IAiTripConceptDayOutline[]
}

export interface IGenerateAiTripInput {
  country: string
  startDate: string
  days: number
  wishes?: string
  pinnedItems?: IAiTripUserPin[]
  approvedConcept?: IApprovedAiTripConcept
}

export interface IAiTripJobStatus {
  status: 'pending' | 'generating' | 'importing' | 'done' | 'needs_input' | 'error'
  stage: string
  logs: string[]
  tripId: string | null
  error: string | null
  progress: number | null
  attempt: number
  attemptsTotal: number
}

export interface IAiTripRepository {
  proposeConcept: (input: IProposeAiTripConceptInput) => Promise<IAiTripConceptProposal>
  generate: (input: IGenerateAiTripInput) => Promise<{ jobId: string }>
  getStatus: (jobId: string) => Promise<IAiTripJobStatus>
}

export interface ITripRepository {
  getAll: (filters?: TripListFilters) => Promise<Trip[]>
  getById: (id: string) => Promise<Trip | null>
  sectionSummary: (tripId: string) => Promise<RouterOutput['trip']['sectionSummary']>
  getByIdWithDays: (id: string, signal?: AbortSignal) => Promise<TripWithDays | null>
  getOrCreateShareSlug: (tripId: string) => Promise<string>
  isShareSlugAvailable: (tripId: string, slug: string) => Promise<boolean>
  create: (data: CreateTripInput) => Promise<Trip>
  update: (id: string, details: UpdateTripInput) => Promise<Trip>
  delete: (id: string) => Promise<Trip>
  getUniqueTags: (params: { query?: string }) => Promise<string[]>
  listByUser: (params: { userId: string, limit: number }) => Promise<Trip[]>
  addParticipant: (tripId: string, userId: string) => Promise<void>
  generateWeather: (params: { tripId: string, placeId?: string, placeIds?: string[], forceRefresh?: boolean }) => Promise<{ weatherByPlaceId: TripWeatherData, fromCache: boolean }>
}

export interface IDayRepository {
  getByTripId: (tripId: string) => Promise<Day[]>
  createNewDay: (dayData: Omit<Day, 'id' | 'activities'>) => Promise<Day>
  updateDayDetails: (id: string, details: Partial<Pick<Day, 'title' | 'description' | 'date' | 'meta' | 'note'>>) => Promise<Day>
  deleteDay: (id: string) => Promise<Day>
  getNote: (params: { dayId: string }) => Promise<string | null>
}

export interface IActivityRepository {
  reschedule: (input: RouterInput['activity']['reschedule']) => Promise<{ dayId: string }>
  create: (activityData: Omit<Activity, 'id'>) => Promise<Activity>
  update: (activityData: Activity) => Promise<Activity>
  remove: (id: string) => Promise<Activity>
}

export type EntityType = 'trip' | 'post' | 'blog' | 'avatar' | 'review' | 'highlight'

export interface TripDocumentResponse {
  id: string
  tripId: string
  url: string
  originalName: string
  sizeBytes: number
  createdAt: string
  variants?: Record<string, string> | null
  metadata: {
    access: DocumentAccess
    folderId: string | null
    title?: string | null
    category?: string | null
    isFavorite?: boolean
    note?: string | null
    variants?: Record<string, string> | null
  }
}

export interface IFileRepository {
  uploadFile: (
    file: File,
    entityId: string,
    entityType: EntityType,
    placement?: string | null,
    timestamp?: string | null,
    comment?: string | null,
    metadata?: Record<string, unknown>,
  ) => Promise<TripMedia>
  uploadFileWithProgress: (
    file: File,
    entityId: string,
    entityType: EntityType,
    placement: string | null,
    onProgress: (percentage: number) => void,
    signal: AbortSignal,
  ) => Promise<TripMedia>
  listImages: (entityId: string, entityType: EntityType, placement?: string) => Promise<TripMedia[]>
  listImageByTrip: (tripId: string, placement: TripMediaPlacement) => Promise<TripMedia[]>
  getAllUserFiles: () => Promise<TripMedia[]>
  deleteFile: (id: string) => Promise<void>
  downloadMediaPreview: (path: string) => Promise<Blob>
  getMetadata: (id: string) => Promise<ImageMetadata | null>
  listDocuments: (tripId: string) => Promise<TripDocumentResponse[]>
  updateDocumentMeta: (
    id: string,
    metadata: {
      access?: DocumentAccess
      folderId?: string | null
      title?: string | null
      category?: string | null
      isFavorite?: boolean
      note?: string | null
    },
  ) => Promise<TripDocumentResponse>
}

export interface IAuthRepository {
  verifyEmail: (payload: { email: string, token: string }) => Promise<{ user: User, token: TokenPair }>
  signIn: (payload: SignInPayload) => Promise<{ user: User, token: TokenPair }>
  signOut: () => Promise<void>
  signUp: (payload: SignUpPayload) => Promise<{ success: boolean, message?: string }>
  refresh: (refreshToken: string) => Promise<{ token: TokenPair }>
  me: () => Promise<User>
  updateStatus: (data: { statusText?: string | null, statusEmoji?: string | null }) => Promise<User>
  updateUser: (data: { name?: string, avatarUrl?: string }) => Promise<User>
  uploadAvatar: (file: File) => Promise<User>
  uploadCover: (file: File) => Promise<User>
}

export interface GetHighlightsFilters {
  cityIds?: string[]
  startDate?: string
  endDate?: string
}

export interface IUserRepository {
  getById: (id: string) => Promise<User>
  listPlans: () => Promise<Plan[]>
  search: (query: string) => Promise<{ id: string, name: string, email: string | null, avatarUrl: string | null }[]>
  getHighlights: (userId: string, limit: number, page: number, filters?: GetHighlightsFilters) => Promise<{ items: Highlight[], total: number }>
  createHighlight: (data: CreateHighlightInput) => Promise<Highlight>
  updateHighlight: (data: UpdateHighlightInput) => Promise<Highlight>
  deleteHighlight: (id: string) => Promise<void>
}

export interface ITripSectionRepository {
  create: (data: { tripId: string, type: TripSectionType, title: string, icon: string | null, content: unknown }) => Promise<TripSection>
  update: (data: { id: string, title?: string | undefined, icon?: string | null | undefined, content?: unknown, expectedUpdatedAt?: string }) => Promise<TripSection>
  delete: (id: string) => Promise<TripSection>
}

export interface ICommentRepository {
  list: (params: { parentId: string, page: number, limit: number }) => Promise<{ data: Comment[], total: number }>
  create: (data: CreateCommentInput) => Promise<Comment>
  update: (data: UpdateCommentInput) => Promise<Comment>
  delete: (params: { commentId: string }) => Promise<Comment>
}

export interface IBlogRepository {
  list: (limit: number, cursor?: string) => Promise<{ items: BlogListItems[], nextCursor?: string }>
  getBySlug: (slug: string) => Promise<BlogPost>
  getById: (id: string) => Promise<BlogPost>
  create: (data: CreateBlogPostInput) => Promise<BlogPost>
  update: (data: UpdateBlogPostInput) => Promise<BlogPost>
  delete: (id: string) => Promise<void>
  deleteImage: (params: { url: string }) => Promise<{ success: boolean }>
}

export interface IMemoryRepository {
  generate: (data: RouterInput['memory']['generate']) => Promise<Omit<MemoryProposal, 'dayId'>>
  applyGenerated: (data: MemoryProposal) => Promise<Memory[]>

  getByTripId: (tripId: string) => Promise<Memory[]>
  create: (data: CreateMemoryInput) => Promise<Memory>
  update: (data: UpdateMemoryInput) => Promise<Memory>
  delete: (id: string) => Promise<Memory>
  applyTakenAtTimestamp: (id: string) => Promise<Memory>
  unassignTimestamp: (id: string) => Promise<Memory>
}

export interface DestinationMapPoint {
  id: string
  type: string
  city: string | null
  latitude: number | null
  longitude: number | null
  country?: {
    name: string
  } | null
}

export interface GetUserReviewsParams {
  userId: string
  type?: 'country' | 'city'
  limit?: number
  page?: number
  countryId?: string
  geoPlaceId?: string
  sortBy?: RouterInput['destinationReview']['getUserReviews']['sortBy']
  sortOrder?: 'asc' | 'desc'
  selectedMetrics?: string[]
}

export interface IDestinationReviewRepository {
  getTripOptions: (geoPlaceId: string) => Promise<RouterOutput['destinationReview']['getTripOptions']>
  getTripDays: (tripId: string) => Promise<RouterOutput['destinationReview']['getTripDays']>
  getCountries: () => Promise<Country[]>
  getUserReviews: (params: GetUserReviewsParams) => Promise<{ items: DestinationReview[], total: number }>
  getMapPoints: (userId: string) => Promise<DestinationMapPoint[]>
  create: (data: CreateDestinationReviewInput) => Promise<DestinationReview>
  update: (params: { id: string } & Partial<CreateDestinationReviewInput>) => Promise<DestinationReview>
  delete: (params: { id: string }) => Promise<void>
}

export enum DatabaseMode {
  REAL = 'real',
  MOCK = 'mock',
}

export interface IDatabaseClient {
  trips: ITripRepository
  days: IDayRepository
  files: IFileRepository
  activities: IActivityRepository
  memories: IMemoryRepository
  auth: IAuthRepository
  user: IUserRepository
  tripSections: ITripSectionRepository
  comments: ICommentRepository
  llm: ILLMRepository
  aiTrips: IAiTripRepository
  places: IPlacesRepository
  geo: IGeoRepository
  blog: IBlogRepository
  marks: IMarksRepository
  notification: INotificationRepository
  posts: IPostRepository
  notes: INoteRepository
  destinationReviews: IDestinationReviewRepository
}
