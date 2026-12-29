package expo.modules.posevideo

import android.content.Context
import android.graphics.Bitmap
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min

class PoseVideoException(message: String) : Exception(message)

/** width e height já consideram a rotação. points: Int16 LE [x, y, z, visibilidade] x 33 por quadro, vezes 10000. */
class PoseVideoResult(
  val width: Int,
  val height: Int,
  val durationMs: Double,
  val times: List<Double>,
  val points: ByteArray,
  val detected: Int,
  val elapsedMs: Double
)

/**
 * Lê o vídeo quadro a quadro (MediaExtractor + MediaCodec) e roda o Pose Landmarker em cada um.
 * Nada sai do aparelho. Não depende do Expo, para poder ser compilado e conferido sozinho.
 */
class PoseVideoAnalyzer(private val context: Context) {
  companion object {
    const val POINTS = 33
    private const val SCALE = 10000f
    private const val MAX_SIDE = 640 // o modelo trabalha em 256 px: mais que isso só gasta tempo
    private const val TIMEOUT_US = 10_000L
    private const val STALL_NS = 15_000_000_000L // decodificador parado há 15 s = desiste
    private const val FORMAT_P010 = 54 // ImageFormat.YCBCR_P010 (vídeo HDR de 10 bits)
  }

  fun analyze(
    uri: Uri,
    model: String,
    maxFps: Int,
    maxSeconds: Int,
    onProgress: (Double) -> Unit,
    isCancelled: () -> Boolean
  ): PoseVideoResult {
    val started = System.nanoTime()
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    var landmarker: PoseLandmarker? = null
    try {
      extractor.setDataSource(context, uri, null)
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true
      } ?: throw PoseVideoException("O arquivo não tem vídeo")
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val mime = format.getString(MediaFormat.KEY_MIME)!!
      val rotation = if (format.containsKey(MediaFormat.KEY_ROTATION)) format.getInteger(MediaFormat.KEY_ROTATION) else 0
      val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
      if (durationUs > maxSeconds * 1_000_000L + 500_000L) throw PoseVideoException("Vídeo com mais de $maxSeconds segundos")

      landmarker = createLandmarker(model)
      format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
      codec = MediaCodec.createDecoderByType(mime)
      codec.configure(format, null, null, 0)
      codec.start()

      val times = ArrayList<Double>()
      var points = ByteBuffer.allocate(600 * POINTS * 4 * 2).order(ByteOrder.LITTLE_ENDIAN)
      val converter = FrameConverter(rotation)
      val info = MediaCodec.BufferInfo()
      val minGapUs = 1_000_000L / max(1, maxFps)
      var firstUs = -1L
      var lastUs = Long.MIN_VALUE
      var lastMs = -1L
      var detected = 0
      var inputDone = false
      var outputDone = false
      var lastActivity = System.nanoTime()

      while (!outputDone) {
        if (isCancelled()) throw PoseVideoException("cancelado")
        if (!inputDone) {
          val i = codec.dequeueInputBuffer(TIMEOUT_US)
          if (i >= 0) {
            val size = extractor.readSampleData(codec.getInputBuffer(i)!!, 0)
            if (size < 0) {
              codec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              codec.queueInputBuffer(i, 0, size, extractor.sampleTime, 0)
              extractor.advance()
            }
          }
        }
        val o = codec.dequeueOutputBuffer(info, TIMEOUT_US)
        if (o < 0) {
          if (System.nanoTime() - lastActivity > STALL_NS) throw PoseVideoException("Não foi possível ler este vídeo")
          continue
        }
        lastActivity = System.nanoTime()
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
        if (info.size > 0) {
          if (firstUs < 0) firstUs = info.presentationTimeUs
          val us = info.presentationTimeUs - firstUs
          // tolerância de 20%: 30 fps com pequenas variações não perde quadros alternados
          if (lastUs == Long.MIN_VALUE || us - lastUs >= minGapUs * 8 / 10) {
            // o landmarker exige milissegundos sempre crescentes
            val ms = max(us / 1000, lastMs + 1)
            val bitmap = codec.getOutputImage(o)?.use { converter.convert(it, MAX_SIDE) }
              ?: throw PoseVideoException("Formato de vídeo não suportado")
            if (points.remaining() < POINTS * 8) {
              val bigger = ByteBuffer.allocate(points.capacity() * 2).order(ByteOrder.LITTLE_ENDIAN)
              points.flip()
              bigger.put(points)
              points = bigger
            }
            val pose = landmarker.detectForVideo(BitmapImageBuilder(bitmap).build(), ms).landmarks().firstOrNull()
            if (pose != null && pose.size == POINTS) {
              detected++
              for (p in pose) {
                points.putShort(quantize(p.x()))
                points.putShort(quantize(p.y()))
                points.putShort(quantize(p.z()))
                points.putShort(quantize(p.visibility().orElse(0f)))
              }
            } else {
              repeat(POINTS * 4) { points.putShort(0) }
            }
            times.add(us / 1000.0)
            lastUs = us
            lastMs = ms
            if (durationUs > 0) onProgress(min(1.0, us.toDouble() / durationUs))
          }
        }
        codec.releaseOutputBuffer(o, false)
      }
      if (times.isEmpty()) throw PoseVideoException("O vídeo não tem quadros")
      val bytes = ByteArray(points.position())
      points.flip()
      points.get(bytes)
      return PoseVideoResult(
        converter.uprightWidth, converter.uprightHeight,
        if (durationUs > 0) durationUs / 1000.0 else times.last(),
        times, bytes, detected, (System.nanoTime() - started) / 1e6
      )
    } finally {
      try { codec?.stop() } catch (_: Exception) {}
      codec?.release()
      extractor.release()
      landmarker?.close()
    }
  }

  private fun quantize(v: Float): Short = (v * SCALE).toInt().coerceIn(-32768, 32767).toShort()

  private fun createLandmarker(model: String): PoseLandmarker {
    val name = if (model == "lite") "lite" else "full"
    // via buffer: funciona mesmo que o empacotador comprima o arquivo
    val bytes = context.assets.open("pose_landmarker_$name.task").use { it.readBytes() }
    val buffer = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder())
    buffer.put(bytes)
    buffer.rewind()
    return PoseLandmarker.createFromOptions(
      context,
      PoseLandmarker.PoseLandmarkerOptions.builder()
        .setBaseOptions(BaseOptions.builder().setModelAssetBuffer(buffer).build())
        .setRunningMode(RunningMode.VIDEO)
        .setNumPoses(1)
        .setMinPoseDetectionConfidence(0.5f)
        .setMinPosePresenceConfidence(0.5f)
        .setMinTrackingConfidence(0.5f)
        .build()
    )
  }

  /** YUV do decodificador -> bitmap em pé e reduzido, numa passada só (amostragem do pixel mais próximo). */
  private class FrameConverter(rotation: Int) {
    private val rot = ((rotation % 360) + 360) % 360
    var uprightWidth = 0
      private set
    var uprightHeight = 0
      private set
    private var pixels = IntArray(0)

    fun convert(image: Image, maxSide: Int): Bitmap {
      val crop = image.cropRect
      val sw = crop.width()
      val sh = crop.height()
      val swap = rot == 90 || rot == 270
      uprightWidth = if (swap) sh else sw
      uprightHeight = if (swap) sw else sh
      val scale = min(1f, maxSide.toFloat() / max(uprightWidth, uprightHeight))
      val w = max(1, (uprightWidth * scale).toInt())
      val h = max(1, (uprightHeight * scale).toInt())
      if (pixels.size != w * h) pixels = IntArray(w * h)

      val (py, pu, pv) = image.planes
      val yb = py.buffer
      val ub = pu.buffer
      val vb = pv.buffer
      // 10 bits: cada amostra ocupa 2 bytes e o mais significativo é o segundo
      val hi = if (image.format == FORMAT_P010) 1 else 0
      for (y in 0 until h) {
        val uy = y * uprightHeight / h
        for (x in 0 until w) {
          val ux = x * uprightWidth / w
          val sx: Int
          val sy: Int
          when (rot) {
            90 -> { sx = uy; sy = sh - 1 - ux }
            180 -> { sx = sw - 1 - ux; sy = sh - 1 - uy }
            270 -> { sx = sw - 1 - uy; sy = ux }
            else -> { sx = ux; sy = uy }
          }
          val cx = sx + crop.left
          val cy = sy + crop.top
          val yy = (yb.get(cy * py.rowStride + cx * py.pixelStride + hi).toInt() and 0xff) - 16
          val ci = (cy shr 1) * pu.rowStride + (cx shr 1) * pu.pixelStride + hi
          val di = (cy shr 1) * pv.rowStride + (cx shr 1) * pv.pixelStride + hi
          val u = (ub.get(ci).toInt() and 0xff) - 128
          val v = (vb.get(di).toInt() and 0xff) - 128
          val c = 298 * max(0, yy)
          val r = ((c + 409 * v + 128) shr 8).coerceIn(0, 255)
          val g = ((c - 100 * u - 208 * v + 128) shr 8).coerceIn(0, 255)
          val b = ((c + 516 * u + 128) shr 8).coerceIn(0, 255)
          pixels[y * w + x] = (0xff shl 24) or (r shl 16) or (g shl 8) or b
        }
      }
      return Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888)
    }
  }
}
