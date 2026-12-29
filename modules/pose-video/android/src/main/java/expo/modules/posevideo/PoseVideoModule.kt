package expo.modules.posevideo

import android.net.Uri
import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext

class AnalyzeOptions : Record {
  @Field val model: String = "full"
  @Field val maxFps: Int = 30
  @Field val maxSeconds: Int = 60
}

class PoseVideoModule : Module() {
  private val running = Mutex()

  @Volatile
  private var cancelled = false

  override fun definition() = ModuleDefinition {
    Name("PoseVideo")

    Events("onProgress")

    AsyncFunction("analyzeVideo") Coroutine { uri: String, options: AnalyzeOptions ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      if (!running.tryLock()) throw CodedException("ERR_POSE_BUSY", "Já existe uma análise em andamento", null)
      try {
        cancelled = false
        withContext(Dispatchers.Default) {
          var lastPercent = -1
          val r = PoseVideoAnalyzer(context).analyze(
            Uri.parse(uri), options.model, options.maxFps, options.maxSeconds,
            onProgress = { p ->
              val percent = (p * 100).toInt()
              if (percent != lastPercent) {
                lastPercent = percent
                sendEvent("onProgress", mapOf("progress" to p))
              }
            },
            isCancelled = { cancelled }
          )
          mapOf(
            "width" to r.width,
            "height" to r.height,
            "durationMs" to r.durationMs,
            "times" to r.times,
            "points" to Base64.encodeToString(r.points, Base64.NO_WRAP),
            "detected" to r.detected,
            "elapsedMs" to r.elapsedMs
          )
        }
      } catch (e: PoseVideoException) {
        throw CodedException(if (cancelled) "ERR_POSE_CANCELLED" else "ERR_POSE_VIDEO", e.message, e)
      } finally {
        running.unlock()
      }
    }

    Function("cancel") {
      cancelled = true
      Unit
    }

    OnDestroy {
      cancelled = true
    }
  }
}
