<script setup lang="ts">
import type { useTripSectionsStore } from '~/components/04.features/trip-info/store/trip-info-sections.store'
import type { useTripPlanStore } from '~/components/04.features/trip-info/trip-plan'
import { TripOverview } from '~/components/04.features/trip-info/trip-overview'
import { bookingLegs } from '~/components/04.features/trip-info/trip-sections/booking-section/lib/booking-legs'
import { AppRoutePaths } from '~/shared/constants/routes'

interface Props {
  plan: ReturnType<typeof useTripPlanStore>
  sections: ReturnType<typeof useTripSectionsStore>
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'edit'): void
}>()

const router = useRouter()

async function handleDeleteTrip() {
  if (await props.plan.deleteCurrentTrip())
    await router.replace(AppRoutePaths.Trip.List)
}
</script>

<template>
  <TripOverview
    :trip="plan.trip"
    :sections="sections.sortedSections"
    :days="plan.days"
    :transport-legs="bookingLegs(sections.sortedSections)"
    class="trip-overview"
    @edit="emit('edit')"
    @delete="handleDeleteTrip"
  />
</template>

<style scoped lang="scss">
.trip-overview {
  padding: 0;
  margin-top: 12px;
}
</style>
