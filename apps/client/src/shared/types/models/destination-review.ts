import type { RouterInput, RouterOutput } from '../trpc'

// Автоматически выводим типы из tRPC роутера
export type Country = RouterOutput['destinationReview']['getCountries'][number]
export type DestinationReview = RouterOutput['destinationReview']['getUserReviews']['items'][number]

export type ReviewTrip = DestinationReview['trips'][number]
export type ReviewTripOption = RouterOutput['destinationReview']['getTripOptions'][number]
export type ReviewTripDay = RouterOutput['destinationReview']['getTripDays'][number]

export type CreateDestinationReviewInput = RouterInput['destinationReview']['create']
