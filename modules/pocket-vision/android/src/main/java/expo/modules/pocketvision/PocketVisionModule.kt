package expo.modules.pocketvision

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Rect
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException

/**
 * Reads text and product barcodes from a photo on the device with ML Kit's bundled models.
 * Nothing is uploaded. Coordinates are normalised to 0..1 with a top-left origin, relative to
 * the photo as the user sees it (EXIF orientation applied before recognition).
 */
class PocketVisionModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PocketVision")

    AsyncFunction("readText") { uri: String, promise: Promise ->
      val bitmap = try {
        loadUprightBitmap(context, uri)
      } catch (e: Throwable) {
        promise.reject("ERR_POCKET_VISION_IMAGE", "Could not open the photo: ${e.message}", e)
        return@AsyncFunction
      }
      val width = bitmap.width
      val height = bitmap.height
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      recognizer.process(InputImage.fromBitmap(bitmap, 0))
        .addOnSuccessListener { text -> promise.resolve(textResult(text, width, height)) }
        .addOnFailureListener { e ->
          promise.reject("ERR_POCKET_VISION_TEXT", e.message ?: "Text recognition failed", e)
        }
        .addOnCompleteListener { recognizer.close() }
    }

    AsyncFunction("detectBarcodes") { uri: String, promise: Promise ->
      val bitmap = try {
        loadUprightBitmap(context, uri)
      } catch (e: Throwable) {
        promise.reject("ERR_POCKET_VISION_IMAGE", "Could not open the photo: ${e.message}", e)
        return@AsyncFunction
      }
      val width = bitmap.width
      val height = bitmap.height
      val options = BarcodeScannerOptions.Builder()
        .setBarcodeFormats(
          Barcode.FORMAT_EAN_13,
          Barcode.FORMAT_EAN_8,
          Barcode.FORMAT_UPC_A,
          Barcode.FORMAT_UPC_E,
          Barcode.FORMAT_CODE_128,
          Barcode.FORMAT_ITF
        )
        .build()
      val scanner = BarcodeScanning.getClient(options)
      scanner.process(InputImage.fromBitmap(bitmap, 0))
        .addOnSuccessListener { barcodes -> promise.resolve(barcodeResult(barcodes, width, height)) }
        .addOnFailureListener { e ->
          promise.reject("ERR_POCKET_VISION_BARCODE", e.message ?: "Barcode reading failed", e)
        }
        .addOnCompleteListener { scanner.close() }
    }
  }

  private fun textResult(text: Text, width: Int, height: Int): Map<String, Any?> {
    val lines = mutableListOf<Map<String, Any?>>()
    text.textBlocks.forEachIndexed { blockIndex, block ->
      for (line in block.lines) {
        val value = line.text.trim()
        val box = line.boundingBox ?: continue
        if (value.isEmpty()) continue
        lines.add(
          normalisedBox(box, width, height) + mapOf(
            "text" to value,
            "confidence" to line.confidence.toDouble(),
            "angle" to line.angle.toDouble(),
            "block" to blockIndex
          )
        )
      }
    }
    return mapOf(
      "width" to width,
      "height" to height,
      "engine" to "mlkit",
      "lines" to lines
    )
  }

  private fun barcodeResult(barcodes: List<Barcode>, width: Int, height: Int): Map<String, Any?> {
    val list = mutableListOf<Map<String, Any?>>()
    for (barcode in barcodes) {
      val data = barcode.rawValue
      if (data.isNullOrEmpty()) continue
      val box = barcode.boundingBox ?: Rect(0, 0, 0, 0)
      list.add(
        normalisedBox(box, width, height) + mapOf(
          "data" to data,
          "type" to typeName(barcode.format),
          "confidence" to null
        )
      )
    }
    return mapOf("width" to width, "height" to height, "barcodes" to list)
  }

  private fun typeName(format: Int): String = when (format) {
    Barcode.FORMAT_EAN_13 -> "ean13"
    Barcode.FORMAT_EAN_8 -> "ean8"
    Barcode.FORMAT_UPC_A -> "upc_a"
    Barcode.FORMAT_UPC_E -> "upc_e"
    Barcode.FORMAT_CODE_128 -> "code128"
    Barcode.FORMAT_ITF -> "itf"
    else -> "other"
  }

  private fun normalisedBox(box: Rect, width: Int, height: Int): Map<String, Any?> {
    val w = width.coerceAtLeast(1).toDouble()
    val h = height.coerceAtLeast(1).toDouble()
    val left = (box.left / w).coerceIn(0.0, 1.0)
    val top = (box.top / h).coerceIn(0.0, 1.0)
    val right = (box.right / w).coerceIn(0.0, 1.0)
    val bottom = (box.bottom / h).coerceIn(0.0, 1.0)
    return mapOf(
      "x" to left,
      "y" to top,
      "width" to (right - left).coerceAtLeast(0.0),
      "height" to (bottom - top).coerceAtLeast(0.0)
    )
  }

  companion object {
    /** Long side cap. Phone photos (12 to 50 MP) are sampled down to at most this many pixels. */
    private const val MAX_SIDE = 4096

    private fun toUri(uri: String): Uri =
      if (uri.startsWith("/")) Uri.fromFile(File(uri)) else Uri.parse(uri)

    /**
     * Decodes the photo, sampled down to MAX_SIDE, and rotates it upright with its EXIF
     * orientation, so the boxes ML Kit returns are relative to the image the user sees.
     */
    fun loadUprightBitmap(context: Context, uriString: String): Bitmap {
      val uri = toUri(uriString)
      val resolver = context.contentResolver

      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      // With inJustDecodeBounds, decodeStream returns null and only fills in the size.
      val boundsStream = resolver.openInputStream(uri) ?: throw IOException("Cannot read $uriString")
      boundsStream.use { BitmapFactory.decodeStream(it, null, bounds) }
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
        throw IOException("Not an image: $uriString")
      }

      var sample = 1
      while (maxOf(bounds.outWidth, bounds.outHeight) / sample > MAX_SIDE) {
        sample *= 2
      }
      val options = BitmapFactory.Options().apply {
        inSampleSize = sample
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }
      val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
        ?: throw IOException("Could not decode $uriString")

      val orientation = try {
        resolver.openInputStream(uri)?.use {
          ExifInterface(it).getAttributeInt(
            ExifInterface.TAG_ORIENTATION,
            ExifInterface.ORIENTATION_NORMAL
          )
        } ?: ExifInterface.ORIENTATION_NORMAL
      } catch (e: Exception) {
        ExifInterface.ORIENTATION_NORMAL
      }

      val matrix = Matrix()
      when (orientation) {
        ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
        ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
        ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
        ExifInterface.ORIENTATION_TRANSPOSE -> {
          matrix.postRotate(90f)
          matrix.postScale(-1f, 1f)
        }
        ExifInterface.ORIENTATION_TRANSVERSE -> {
          matrix.postRotate(-90f)
          matrix.postScale(-1f, 1f)
        }
        else -> return decoded
      }
      val upright = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
      if (upright != decoded) decoded.recycle()
      return upright
    }
  }
}
