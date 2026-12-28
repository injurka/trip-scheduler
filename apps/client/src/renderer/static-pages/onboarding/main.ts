import View from '~/components/05.modules/onboarding/ui/onboarding-view.vue'
import { createStaticPageApp } from '../app'
import { mountStaticPage } from '../telemetry'
import '../styles'

mountStaticPage(createStaticPageApp(View), 'onboarding')
