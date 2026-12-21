package com.depthcasts.app.cast

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper

/**
 * Monitors the active Wi-Fi network for Google Cast receivers (`_googlecast._tcp.`) using
 * Android's built-in NsdManager. Calls [onTargetsChanged] with `true` only while connected
 * to Wi-Fi and at least one Cast target is discovered on the local network.
 */
class CastTargetMonitor(
  context: Context,
  private val onTargetsChanged: (Boolean) -> Unit,
) {
  companion object {
    private const val GOOGLE_CAST_SERVICE_TYPE = "_googlecast._tcp."
  }

  private val appContext = context.applicationContext
  private val mainHandler = Handler(Looper.getMainLooper())
  private val connectivityManager =
    appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
  private val nsdManager =
    appContext.getSystemService(Context.NSD_SERVICE) as? NsdManager

  private val discoveredServices = mutableSetOf<String>()
  private var discoveryListener: NsdManager.DiscoveryListener? = null
  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  private var started = false
  private var lastEmitted: Boolean? = null

  fun start() {
    if (started) return
    started = true
    emit(false)

    val cm = connectivityManager ?: return
    val callback = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) {
        mainHandler.post { startNsdDiscovery() }
      }

      override fun onLost(network: Network) {
        mainHandler.post {
          if (!isOnWifi()) {
            stopNsdDiscovery(clearTargets = true)
          }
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

    if (isOnWifi()) {
      mainHandler.post { startNsdDiscovery() }
    }
  }

  fun stop() {
    if (!started) return
    started = false
    networkCallback?.let { cb ->
      runCatching { connectivityManager?.unregisterNetworkCallback(cb) }
    }
    networkCallback = null
    mainHandler.post { stopNsdDiscovery(clearTargets = true) }
  }

  private fun isOnWifi(): Boolean {
    val cm = connectivityManager ?: return false
    val active = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(active) ?: return false
    return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
  }

  private fun startNsdDiscovery() {
    if (!started || discoveryListener != null) return
    val manager = nsdManager ?: return

    val listener = object : NsdManager.DiscoveryListener {
      override fun onStartDiscoveryFailed(serviceType: String?, errorCode: Int) {
        mainHandler.post { stopNsdDiscovery(clearTargets = true) }
      }

      override fun onStopDiscoveryFailed(serviceType: String?, errorCode: Int) {
        mainHandler.post { discoveryListener = null }
      }

      override fun onDiscoveryStarted(serviceType: String?) {}

      override fun onDiscoveryStopped(serviceType: String?) {
        mainHandler.post { discoveryListener = null }
      }

      override fun onServiceFound(serviceInfo: NsdServiceInfo?) {
        val name = serviceInfo?.serviceName?.takeIf { it.isNotBlank() } ?: return
        mainHandler.post {
          discoveredServices.add(name)
          emit(discoveredServices.isNotEmpty())
        }
      }

      override fun onServiceLost(serviceInfo: NsdServiceInfo?) {
        val name = serviceInfo?.serviceName?.takeIf { it.isNotBlank() } ?: return
        mainHandler.post {
          discoveredServices.remove(name)
          emit(discoveredServices.isNotEmpty())
        }
      }
    }

    discoveryListener = listener
    runCatching {
      manager.discoverServices(GOOGLE_CAST_SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, listener)
    }.onFailure {
      discoveryListener = null
      emit(false)
    }
  }

  private fun stopNsdDiscovery(clearTargets: Boolean) {
    discoveryListener?.let { listener ->
      runCatching { nsdManager?.stopServiceDiscovery(listener) }
    }
    discoveryListener = null
    if (clearTargets) {
      discoveredServices.clear()
      emit(false)
    }
  }

  private fun emit(available: Boolean) {
    if (lastEmitted == available) return
    lastEmitted = available
    onTargetsChanged(available)
  }
}
