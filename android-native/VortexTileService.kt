package com.vortex.app

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.content.Intent

class VortexTileService : TileService() {
    override fun onClick() {
        super.onClick()
        val intent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val unlockAndRun = Runnable {
            startActivityAndCollapse(intent)
        }
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            unlockAndRun.run()
        } else {
            @Suppress("DEPRECATION")
            unlockAndRun.run()
        }
    }

    override fun onStartListening() {
        super.onStartListening()
        qsTile?.state = Tile.STATE_ACTIVE
        qsTile?.updateTile()
    }
}
