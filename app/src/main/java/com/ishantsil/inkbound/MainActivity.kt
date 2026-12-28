package com.ishantsil.inkbound

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.view.View
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.content.ContentValues
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebResourceRequest
import android.webkit.WebViewClient
import org.json.JSONObject
import android.widget.Toast

class MainActivity : Activity() {

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingBackupJson: String? = null
    private var locationCallbackPending = false
    private var pendingCameraUri: Uri? = null
    private var pendingMicPermissionRequest: PermissionRequest? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Bars match the screen edge to edge: navy on the leather cover,
        // parchment on every inner screen. JS calls DiaryNative.setBarColor
        // on each screen switch; start navy because the cover shows first.
        applyBars("#1C1D34", darkIcons = false)
        webView = WebView(this)
        webView.setBackgroundColor(Color.parseColor("#1C1D34"))
        webView.layoutParams = android.view.ViewGroup.LayoutParams(
            android.view.ViewGroup.LayoutParams.MATCH_PARENT,
            android.view.ViewGroup.LayoutParams.MATCH_PARENT
        )
        setContentView(webView)
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.loadWithOverviewMode = true
        settings.useWideViewPort = true
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.setSupportZoom(false)
        // Voice notes play from a tap in the page; allow the audio
        // element to start without an extra native gesture gate.
        @Suppress("DEPRECATION")
        settings.mediaPlaybackRequiresUserGesture = false
        // World Map corner loads tiles + place search over the network;
        // everything else works offline.
        @Suppress("DEPRECATION")
        settings.setGeolocationEnabled(true)
        webView.webViewClient = object : WebViewClient() {
            // Developer contact links (mailto / Instagram) open in the
            // real apps instead of loading inside the diary WebView.
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url?.toString() ?: return false
                if (url.startsWith("mailto:") || url.startsWith("https://") ||
                    url.startsWith("http://")
                ) {
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        true
                    } catch (e: Exception) {
                        true
                    }
                }
                return false
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            // Voice notes: the page asks for the microphone through
            // getUserMedia. Grant audio capture only, and only once
            // the Android RECORD_AUDIO permission is granted; ask for
            // it at runtime first if needed. Denial is reported back
            // to the page (and a toast) — never silent.
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val wantsAudio = request.resources?.contains(
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE
                ) == true
                if (!wantsAudio) {
                    request.deny()
                    return
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
                    PackageManager.PERMISSION_GRANTED
                ) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingMicPermissionRequest?.deny()
                    pendingMicPermissionRequest = request
                    requestPermissions(
                        arrayOf(Manifest.permission.RECORD_AUDIO),
                        MIC_REQUEST
                    )
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                if (pendingMicPermissionRequest === request) {
                    pendingMicPermissionRequest = null
                }
                super.onPermissionRequestCanceled(request)
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                pendingCameraUri = null
                val acceptTypes = fileChooserParams?.acceptTypes?.filter { it.isNotBlank() }
                val wantsImages = acceptTypes.isNullOrEmpty() ||
                    acceptTypes.any { it.startsWith("image") }
                val allowMultiple =
                    fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE
                // ACTION_OPEN_DOCUMENT is the reliable picker on modern
                // Samsung/Android: real gallery + files, multiple select,
                // and a read grant the WebView can actually open.
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (wantsImages) "image/*" else "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                val chooser = Intent.createChooser(intent, "Choose a photo")
                // Offer the camera too (API 29+: insert into MediaStore,
                // no storage permission or FileProvider needed).
                if (wantsImages && Build.VERSION.SDK_INT >= 29) {
                    try {
                        val values = ContentValues().apply {
                            put(MediaStore.Images.Media.DISPLAY_NAME,
                                "inkbound-${System.currentTimeMillis()}.jpg")
                            put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                        }
                        val cameraUri = contentResolver.insert(
                            MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values
                        )
                        if (cameraUri != null) {
                            pendingCameraUri = cameraUri
                            val cameraIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                                putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
                                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            }
                            chooser.putExtra(
                                Intent.EXTRA_INITIAL_INTENTS,
                                arrayOf<Intent>(cameraIntent)
                            )
                        }
                    } catch (e: Exception) {
                        pendingCameraUri = null
                    }
                }
                return try {
                    startActivityForResult(chooser, FILE_CHOOSER_REQUEST)
                    true
                } catch (e: Exception) {
                    this@MainActivity.filePathCallback = null
                    pendingCameraUri = null
                    false
                }
            }
        }
        webView.addJavascriptInterface(NativeBridge(), "DiaryNative")
        ReminderScheduler.ensureChannel(this)
        if (savedInstanceState == null) {
            webView.loadUrl("file:///android_asset/www/index.html")
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            FILE_CHOOSER_REQUEST -> {
                val uris = mutableListOf<Uri>()
                if (resultCode == RESULT_OK && data != null) {
                    data.data?.let { uris.add(it) }
                    val clip = data.clipData
                    if (clip != null) {
                        for (i in 0 until clip.itemCount) {
                            clip.getItemAt(i).uri?.let { if (!uris.contains(it)) uris.add(it) }
                        }
                    }
                }
                if (uris.isEmpty() && resultCode == RESULT_OK) {
                    // Camera capture returns no data; the photo is at the
                    // MediaStore Uri we prepared. Only use it if bytes landed.
                    val cam = pendingCameraUri
                    if (cam != null) {
                        try {
                            val size = contentResolver.openAssetFileDescriptor(cam, "r")
                                ?.use { it.length } ?: 0L
                            if (size > 0) uris.add(cam)
                            else contentResolver.delete(cam, null, null)
                        } catch (e: Exception) {
                            try { contentResolver.delete(cam, null, null) } catch (_: Exception) { }
                        }
                    }
                } else {
                    // Cancelled, or gallery chosen: drop the empty camera
                    // placeholder so no blank photo lands in the gallery.
                    pendingCameraUri?.let {
                        try { contentResolver.delete(it, null, null) } catch (_: Exception) { }
                    }
                }
                pendingCameraUri = null
                filePathCallback?.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
                filePathCallback = null
            }
            BACKUP_CREATE_REQUEST -> {
                val json = pendingBackupJson
                pendingBackupJson = null
                val uri = if (resultCode == RESULT_OK) data?.data else null
                if (uri != null && json != null) {
                    Thread {
                        try {
                            contentResolver.openOutputStream(uri)?.use { out ->
                                out.write(json.toByteArray(Charsets.UTF_8))
                            } ?: throw IllegalStateException("Could not open the chosen file")
                            runOnUiThread { jsCallback("onBackupExported", null) }
                        } catch (e: Exception) {
                            runOnUiThread { jsCallback("onBackupError", e.message ?: "Backup failed") }
                        }
                    }.start()
                } else if (json != null) {
                    jsCallback("onBackupError", "Backup cancelled")
                }
            }
            BACKUP_OPEN_REQUEST -> {
                val uri = if (resultCode == RESULT_OK) data?.data else null
                if (uri == null) {
                    jsCallback("onBackupError", "Restore cancelled")
                } else {
                    Thread {
                        try {
                            val text = contentResolver.openInputStream(uri)?.use { input ->
                                input.readBytes().toString(Charsets.UTF_8)
                            } ?: throw IllegalStateException("Could not open the chosen file")
                            runOnUiThread { jsCallback("onBackupImported", text) }
                        } catch (e: Exception) {
                            runOnUiThread { jsCallback("onBackupError", e.message ?: "Restore failed") }
                        }
                    }.start()
                }
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        webView.evaluateJavascript("window.handleBack ? window.handleBack() : false") { value ->
            if (value != "true") finish()
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == MIC_REQUEST) {
            val pending = pendingMicPermissionRequest
            pendingMicPermissionRequest = null
            if (grantResults.any { it == PackageManager.PERMISSION_GRANTED }) {
                pending?.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
            } else {
                pending?.deny()
                val msg = "Microphone permission denied — allow Microphone " +
                    "for Inkbound in Android Settings, then tap Record again"
                Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
                jsCallback("onMicPermissionDenied", msg)
            }
        }
        if (requestCode == LOCATION_REQUEST && locationCallbackPending) {
            if (grantResults.any { it == PackageManager.PERMISSION_GRANTED }) {
                fetchLocation()
            } else {
                locationCallbackPending = false
                jsCallback("onLocationError", "Location permission was not granted")
            }
        }
    }

    // Paint status + navigation bars (and window/WebView background, so
    // no contrasting strip flashes at the edges) one colour, with dark
    // icons on light parchment and light icons on navy/candlelight.
    private fun applyBars(hex: String, darkIcons: Boolean) {
        val color = try { Color.parseColor(hex) } catch (e: Exception) { return }
        window.statusBarColor = color
        window.navigationBarColor = color
        window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(color))
        if (::webView.isInitialized) webView.setBackgroundColor(color)
        var flags = window.decorView.systemUiVisibility
        flags = if (darkIcons) {
            flags or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
                View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        } else {
            flags and View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv() and
                View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR.inv()
        }
        window.decorView.systemUiVisibility = flags
        if (Build.VERSION.SDK_INT >= 30) {
            val controller = window.insetsController
            val mask = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            controller?.setSystemBarsAppearance(if (darkIcons) mask else 0, mask)
        }
    }

    private fun jsCallback(name: String, arg: String?) {
        val script = if (arg == null) "window.$name && window.$name()"
        else "window.$name && window.$name(${JSONObject.quote(arg)})"
        webView.evaluateJavascript(script, null)
    }

    private fun fetchLocation() {
        val manager = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val providers = listOf(
            LocationManager.GPS_PROVIDER,
            LocationManager.NETWORK_PROVIDER,
            LocationManager.PASSIVE_PROVIDER
        ).filter { manager.isProviderEnabled(it) }
        var best: Location? = null
        for (provider in providers) {
            try {
                @Suppress("MissingPermission")
                val loc = manager.getLastKnownLocation(provider)
                if (loc != null && (best == null || loc.time > best.time)) best = loc
            } catch (e: SecurityException) {
                // Permission revoked between check and read.
            }
        }
        if (best != null && System.currentTimeMillis() - best.time < 10 * 60 * 1000) {
            locationCallbackPending = false
            deliverLocation(best)
            return
        }
        if (providers.isEmpty()) {
            locationCallbackPending = false
            jsCallback("onLocationError", "Location is turned off on this phone")
            return
        }
        val handler = Handler(Looper.getMainLooper())
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                handler.removeCallbacksAndMessages(null)
                try { manager.removeUpdates(this) } catch (e: Exception) { }
                if (locationCallbackPending) {
                    locationCallbackPending = false
                    deliverLocation(location)
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        try {
            @Suppress("MissingPermission")
            manager.requestLocationUpdates(providers.first(), 0L, 0f, listener, Looper.getMainLooper())
        } catch (e: Exception) {
            locationCallbackPending = false
            if (best != null) deliverLocation(best)
            else jsCallback("onLocationError", "Could not get your location")
            return
        }
        handler.postDelayed({
            try { manager.removeUpdates(listener) } catch (e: Exception) { }
            if (locationCallbackPending) {
                locationCallbackPending = false
                if (best != null) deliverLocation(best)
                else jsCallback("onLocationError", "Could not get your location in time")
            }
        }, 15_000)
    }

    private fun deliverLocation(location: Location) {
        webView.evaluateJavascript(
            "window.onNativeLocation && window.onNativeLocation(${location.latitude}, ${location.longitude})",
            null
        )
    }

    inner class NativeBridge {

        @JavascriptInterface
        fun setBarColor(hex: String, darkIcons: Boolean) {
            runOnUiThread { applyBars(hex, darkIcons) }
        }

        @JavascriptInterface
        fun setMapTouch(active: Boolean) {
            // While a finger is on the map, stop any parent from
            // intercepting the gesture so Leaflet drag/pinch gets it.
            runOnUiThread {
                webView.parent?.requestDisallowInterceptTouchEvent(active)
            }
        }

        @JavascriptInterface
        fun setReminder(enabled: Boolean, hour: Int, minute: Int) {
            runOnUiThread {
                ReminderScheduler.save(this@MainActivity, enabled, hour, minute)
                if (enabled) {
                    if (Build.VERSION.SDK_INT >= 33 &&
                        checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
                        PackageManager.PERMISSION_GRANTED
                    ) {
                        requestPermissions(
                            arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                            NOTIFICATION_REQUEST
                        )
                    }
                    ReminderScheduler.schedule(this@MainActivity)
                } else {
                    ReminderScheduler.cancel(this@MainActivity)
                }
            }
        }

        @JavascriptInterface
        fun exportPdf() {
            runOnUiThread {
                val printManager = getSystemService(PRINT_SERVICE) as PrintManager
                val adapter = webView.createPrintDocumentAdapter("Inkbound")
                val attributes = PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A5)
                    .setResolution(PrintAttributes.Resolution("inkbound", "inkbound", 300, 300))
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .build()
                printManager.print("Inkbound", adapter, attributes)
            }
        }

        @JavascriptInterface
        fun exportBackup(json: String) {
            runOnUiThread {
                pendingBackupJson = json
                val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "application/json"
                    putExtra(Intent.EXTRA_TITLE, "inkbound-backup.json")
                }
                try {
                    startActivityForResult(intent, BACKUP_CREATE_REQUEST)
                } catch (e: Exception) {
                    pendingBackupJson = null
                    jsCallback("onBackupError", "No app found to save the backup file")
                }
            }
        }

        @JavascriptInterface
        fun importBackup() {
            runOnUiThread {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(
                        Intent.EXTRA_MIME_TYPES,
                        arrayOf("application/json", "text/plain", "application/octet-stream")
                    )
                }
                try {
                    startActivityForResult(intent, BACKUP_OPEN_REQUEST)
                } catch (e: Exception) {
                    jsCallback("onBackupError", "No app found to open the backup file")
                }
            }
        }

        @JavascriptInterface
        fun requestLocation() {
            runOnUiThread {
                locationCallbackPending = true
                val fine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                val coarse = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                if (fine == PackageManager.PERMISSION_GRANTED ||
                    coarse == PackageManager.PERMISSION_GRANTED
                ) {
                    fetchLocation()
                } else {
                    requestPermissions(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        ),
                        LOCATION_REQUEST
                    )
                }
            }
        }
    }

    companion object {
        private const val FILE_CHOOSER_REQUEST = 1001
        private const val NOTIFICATION_REQUEST = 1002
        private const val BACKUP_CREATE_REQUEST = 1003
        private const val BACKUP_OPEN_REQUEST = 1004
        private const val LOCATION_REQUEST = 1005
        private const val MIC_REQUEST = 1006
    }
}
