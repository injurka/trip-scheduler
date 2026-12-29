package ru.tripscheduler.tracking

import org.junit.Assert.assertEquals
import org.junit.Test

class WebViewSafeAreaTest {
    private val bars = SafeAreaInsets(left = 48, top = 72, right = 0, bottom = 96)

    @Test fun edgeToEdgeKeepsTheWholeOverlap() {
        assertEquals(bars, bars.insideWebView(2000, 1200, 0, 0, 2000, 1200))
    }

    @Test fun excludesSpaceAlreadyReservedByTheNativeContainerOrKeyboard() {
        assertEquals(
            SafeAreaInsets(0, 0, 0, 0),
            bars.insideWebView(2000, 1200, 48, 72, 1952, 600),
        )
    }

    @Test fun accountsForPartialOverlapOnEachSideInWindowCoordinates() {
        assertEquals(
            SafeAreaInsets(20, 42, 30, 56),
            bars.copy(right = 60).insideWebView(2000, 1200, 28, 30, 1942, 1130),
        )
    }

    @Test fun overflowOutsideTheWindowIsNotAnExtraSystemBar() {
        assertEquals(bars, bars.insideWebView(2000, 1200, -10, -20, 2020, 1260))
    }
}
