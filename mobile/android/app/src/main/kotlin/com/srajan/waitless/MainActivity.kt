package com.srajan.waitless

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/** The Android side of lib/data/turn_alerts.dart. */
class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null
    private var openedWith: String? = null
    private var waiting: Pair<TurnAlert, MethodChannel.Result>? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        openedWith = placeIn(intent)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "waitless/turn").also {
            it.setMethodCallHandler(::handle)
        }
    }

    private fun handle(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "openedWith" -> result.success(openedWith.also { openedWith = null })
            "current" -> result.success(TurnAlert.saved(this)?.let { mapOf("placeId" to it.placeId, "at" to it.at) })
            "cancel" -> { TurnAlert.cancel(this); result.success(null) }
            "set" -> askThenSet(
                TurnAlert(call.argument("placeId")!!, call.argument("name")!!, call.argument<Number>("at")!!.toLong()),
                result,
            )
            else -> result.notImplemented()
        }
    }

    private fun askThenSet(alert: TurnAlert, result: MethodChannel.Result) {
        val needsPermission = Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needsPermission && waiting == null) {
            waiting = alert to result
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), ASK_NOTIFICATIONS)
        } else {
            set(alert, result)
        }
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code != ASK_NOTIFICATIONS) return
        waiting?.let { (alert, result) -> waiting = null; set(alert, result) }
    }

    private fun set(alert: TurnAlert, result: MethodChannel.Result) {
        when {
            !TurnAlert.canNotify(this) -> result.success("notificationsOff")
            !TurnAlert.canRingOnTime(this) -> {
                // Android 14 and later keep exact alarms off until the user allows them.
                if (Build.VERSION.SDK_INT >= 31) {
                    startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName")))
                }
                result.success("alarmsOff")
            }
            else -> { TurnAlert.set(this, alert); result.success("set") }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        placeIn(intent)?.let { channel?.invokeMethod("open", it) }
    }

    /** The id in waitless://place/<id>, or null. Reopening from Recents must not repeat an old link. */
    private fun placeIn(intent: Intent?): String? {
        val uri = intent?.data ?: return null
        val old = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        return uri.lastPathSegment.takeIf { !old && uri.scheme == "waitless" && uri.host == "place" }
    }

    private companion object { const val ASK_NOTIFICATIONS = 1 }
}
