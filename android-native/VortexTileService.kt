package com.vortex.app

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.content.Intent
import android.app.PendingIntent
import android.os.Build
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.os.Handler
import android.os.Looper
import android.app.ActivityManager
import java.io.File

class VortexTileService : TileService() {
    
    private val mainHandler = Handler(Looper.getMainLooper())
    private var stateReceiver: BroadcastReceiver? = null
    private var isRegistered = false
    private var currentModeIndex = 0
    private val modes = arrayOf("VORTEX ACTIVE", "OFFLINE LLM", "VOICE WAKE", "SHIZUKU")

    override fun onCreate() {
        super.onCreate()
        registerStateReceiver()
    }

    override fun onClick() {
        super.onClick()
        try {
            cycleTileState()
            val intent = Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra("QUICK_SETTINGS_TOGGLE", true)
                putExtra("VORTEX_MODE_INDEX", currentModeIndex)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val pendingIntent = PendingIntent.getActivity(
                    this,
                    0,
                    intent,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                )
                startActivityAndCollapse(pendingIntent)
            } else {
                @Suppress("DEPRECATION")
                startActivityAndCollapse(intent)
            }
        } catch (e: Exception) {
            handleTileClickFallback()
        }
    }

    override fun onStartListening() {
        super.onStartListening()
        try {
            updateTileAppearance()
            registerStateReceiver()
        } catch (e: Exception) {
            fallbackTileState()
        }
    }

    override fun onStopListening() {
        super.onStopListening()
        unregisterStateReceiver()
    }

    override fun onDestroy() {
        super.onDestroy()
        unregisterStateReceiver()
    }

    private fun cycleTileState() {
        try {
            currentModeIndex = (currentModeIndex + 1) % modes.size
            updateTileAppearance()
            val broadcastIntent = Intent("com.vortex.app.ACTION_TILE_MODE_CHANGED").apply {
                putExtra("MODE_INDEX", currentModeIndex)
                putExtra("MODE_NAME", modes[currentModeIndex])
                setPackage(packageName)
            }
            sendBroadcast(broadcastIntent)
        } catch (e: Exception) {
            fallbackTileState()
        }
    }

    private fun updateTileAppearance() {
        try {
            qsTile?.let { tile ->
                val memoryInfo = ActivityManager.MemoryInfo()
                val activityManager = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
                activityManager?.getMemoryInfo(memoryInfo)
                val freeMb = memoryInfo.availMem / (1024 * 1024)

                if (freeMb < 600) {
                    tile.state = Tile.STATE_INACTIVE
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        tile.subtitle = "LOW RAM: ${freeMb}MB"
                    }
                    tile.label = "VORTEX (OOM)"
                } else {
                    tile.state = Tile.STATE_ACTIVE
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        tile.subtitle = modes[currentModeIndex]
                    }
                    tile.label = "VORTEX AI"
                }
                tile.updateTile()
            }
        } catch (e: Exception) {
            fallbackTileState()
        }
    }

    private fun fallbackTileState() {
        try {
            qsTile?.let { tile ->
                tile.state = Tile.STATE_INACTIVE
                tile.label = "VORTEX"
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    tile.subtitle = "READY"
                }
                tile.updateTile()
            }
        } catch (ignored: Exception) {
        }
    }

    private fun handleTileClickFallback() {
        try {
            val fallbackIntent = Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            startActivity(fallbackIntent)
        } catch (ignored: Exception) {
        }
    }

    private fun registerStateReceiver() {
        if (isRegistered) return
        try {
            stateReceiver = object : BroadcastReceiver() {
                override fun onReceive(context: Context?, intent: Intent?) {
                    if (intent?.action == "com.vortex.app.ACTION_UPDATE_TILE") {
                        mainHandler.post {
                            updateTileAppearance()
                        }
                    }
                }
            }
            val filter = IntentFilter("com.vortex.app.ACTION_UPDATE_TILE")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(stateReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(stateReceiver, filter)
            }
            isRegistered = true
        } catch (e: Exception) {
            isRegistered = false
        }
    }

    private fun unregisterStateReceiver() {
        if (!isRegistered) return
        try {
            stateReceiver?.let {
                unregisterReceiver(it)
            }
            isRegistered = false
        } catch (e: Exception) {
            isRegistered = false
        }
    }
}
