package ru.tripscheduler.tracking

import android.view.View
import android.webkit.WebView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** Physical pixels still covered by system UI after Android has positioned the WebView. */
internal data class SafeAreaInsets(val left: Int, val top: Int, val right: Int, val bottom: Int) {
    fun insideWebView(
        windowWidth: Int,
        windowHeight: Int,
        x: Int,
        y: Int,
        width: Int,
        height: Int,
    ) = SafeAreaInsets(
        (left - x).coerceIn(0, minOf(left, width)),
        (top - y).coerceIn(0, minOf(top, height)),
        (right - (windowWidth - x - width)).coerceIn(0, minOf(right, width)),
        (bottom - (windowHeight - y - height)).coerceIn(0, minOf(bottom, height)),
    )
}

internal class WebViewSafeArea(
    private val webView: WebView,
    private val publish: (SafeAreaInsets) -> Unit,
) {
    // Wry sets the WebView as the activity's content. Leave WebView's own inset
    // handling (including IME/visual viewport updates) intact.
    private val content = webView.parent as? View
    private val position = IntArray(2)
    private var last: SafeAreaInsets? = null
    private val readInsets = Runnable { update() }
    private val layoutListener = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> update() }

    init {
        content?.setOnApplyWindowInsetsListener { view, insets ->
            webView.removeCallbacks(readInsets)
            webView.post(readInsets)
            view.onApplyWindowInsets(insets)
        }
        webView.addOnLayoutChangeListener(layoutListener)
        refresh()
    }

    fun refresh() {
        // The JS listener can subscribe after the first layout or after a page reload.
        last = null
        webView.requestApplyInsets()
        update()
    }

    fun dispose() {
        content?.setOnApplyWindowInsetsListener(null)
        webView.removeOnLayoutChangeListener(layoutListener)
        webView.removeCallbacks(readInsets)
    }

    private fun update() {
        if (!webView.isLaidOut || webView.width == 0 || webView.height == 0) return
        val root = webView.rootView
        val insets = ViewCompat.getRootWindowInsets(webView)?.getInsets(
            WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        ) ?: return
        webView.getLocationInWindow(position)
        val area = SafeAreaInsets(insets.left, insets.top, insets.right, insets.bottom)
            .insideWebView(root.width, root.height, position[0], position[1], webView.width, webView.height)
        if (area != last) {
            publish(area)
            last = area
        }
    }
}
