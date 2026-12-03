package com.vortex.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class VortexBridgePackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        val modules = mutableListOf<NativeModule>()
        try {
            modules.add(VortexBridgeModule(reactContext))
        } catch (e: Exception) {
        }
        try {
            modules.add(VortexMemoryArbiter(reactContext))
        } catch (e: Exception) {
        }
        try {
            modules.add(VortexVoiceEngine(reactContext))
        } catch (e: Exception) {
        }
        return modules
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return emptyList()
    }
}
