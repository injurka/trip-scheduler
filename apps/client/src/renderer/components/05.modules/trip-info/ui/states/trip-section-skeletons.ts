import type { Component } from 'vue'
import DocumentsSkeleton from '~/components/04.features/trip-info/trip-sections/documents-section/ui/documents-skeleton.vue'
import MemoriesSectionSkeleton from '~/components/04.features/trip-info/trip-sections/memories-section/ui/memories-section-skeleton.vue'
import NotesSkeleton from '~/components/04.features/trip-info/trip-sections/notes-section/ui/notes-skeleton.vue'
import { TripSectionType } from '~/shared/types/models/trip'
import TripBookingsSkeleton from './trip-bookings-skeleton.vue'
import TripChecklistSkeleton from './trip-checklist-skeleton.vue'
import TripFinancesSkeleton from './trip-finances-skeleton.vue'

export const tripSectionSkeletons: Partial<Record<TripSectionType, Component>> = {
  [TripSectionType.BOOKINGS]: TripBookingsSkeleton,
  [TripSectionType.CHECKLIST]: TripChecklistSkeleton,
  [TripSectionType.DOCUMENTS]: DocumentsSkeleton,
  [TripSectionType.FINANCES]: TripFinancesSkeleton,
  [TripSectionType.MEMORIES]: MemoriesSectionSkeleton,
  [TripSectionType.NOTES]: NotesSkeleton,
}
