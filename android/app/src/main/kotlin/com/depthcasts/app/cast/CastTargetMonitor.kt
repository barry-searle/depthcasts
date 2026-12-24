package com.depthcasts.app.cast

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Handler
import android.os.Looper

/**
 * Passively tracks Wi-Fi availability so the top-right Cast icon is hidden on cellular networks
 * without invoking active mDNS/NSD discovery on startup (which on Android 17 / API 37 triggers
 * an unwanted system device-picker prompt before the user ever taps Cast).
 */
class CastTargetMonitor(
  context: Context,
  private val onTargetsChanged: (Boolean) -> Unit,
) {
  private val appContext = context.applicationContext
  private val mainHandler = Handler(Looper.getMainLooper())
  private val connectivityManager =
    appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  private var started = false
  private var lastEmitted: Boolean? = null

  fun start() {
    if (started) return
    started = true
    emit(isOnWifi())

    val cm = connectivityManager ?: return
    val callback = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) {
        mainHandler.post { emit(true) }
      }

      override fun onLost(network: Network) {
        mainHandler.post { emit(isOnWifi()) }
      }

      override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
        mainHandler.post {
          emit(networkCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || isOnWifi())
        }
      }
    }
    networkCallback = callback

    runCatching {
      val request = NetworkRequest.Builder()
        .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
        .build()
      cm.registerNetworkCallback(request, callback)
    }
  }

  fun stop() {
    if (!started) return
    started = false
    networkCallback?.let { cb ->
      runCatching { connectivityManager?.unregisterNetworkCallback(cb) }
    }
    networkCallback = null
  }

  private fun isOnWifi(): Boolean {
    val cm = connectivityManager ?: return false
    val active = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(active) ?: return false
    return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
  }

  private fun emit(available: Boolean) {
    if (lastEmitted == available) return
    lastEmitted = available
    onTargetsChanged(available)
  }
}
