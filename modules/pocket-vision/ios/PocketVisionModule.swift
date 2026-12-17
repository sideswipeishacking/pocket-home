import CoreGraphics
import ExpoModulesCore
import Foundation
import ImageIO
import Vision

/**
 Reads text and product barcodes from a photo on the device with Apple's Vision framework.
 Nothing is uploaded. Coordinates are normalised to 0...1 with a top-left origin, relative to
 the photo as the user sees it (EXIF orientation applied).
 */
public class PocketVisionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PocketVision")

    AsyncFunction("readText") { (uri: String, promise: Promise) in
      PocketVisionModule.queue.async {
        do {
          let result: [String: Any] = try PocketVisionReader.readText(uri: uri)
          promise.resolve(result as Any)
        } catch let failure as PocketVisionFailure {
          promise.reject(failure.code, failure.message)
        } catch {
          promise.reject("ERR_POCKET_VISION_TEXT", error.localizedDescription)
        }
      }
    }

    AsyncFunction("detectBarcodes") { (uri: String, promise: Promise) in
      PocketVisionModule.queue.async {
        do {
          let result: [String: Any] = try PocketVisionReader.detectBarcodes(uri: uri)
          promise.resolve(result as Any)
        } catch let failure as PocketVisionFailure {
          promise.reject(failure.code, failure.message)
        } catch {
          promise.reject("ERR_POCKET_VISION_BARCODE", error.localizedDescription)
        }
      }
    }
  }

  // Vision requests are synchronous and can take a second on large photos: keep them off the
  // JS thread and off the main thread.
  private static let queue = DispatchQueue(label: "xyz.snapstudios.pockethome.vision", qos: .userInitiated)
}

struct PocketVisionFailure: Error {
  let code: String
  let message: String
}

struct PocketVisionImage {
  let cgImage: CGImage
  let orientation: CGImagePropertyOrientation
  /// Size of the upright image (after the EXIF orientation is applied).
  let width: Int
  let height: Int
}

enum PocketVisionReader {
  static let textLanguages = ["de-DE", "en-US"]

  static func readText(uri: String) throws -> [String: Any] {
    let image = try loadImage(uri: uri)
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    if let supported = try? request.supportedRecognitionLanguages() {
      let languages = textLanguages.filter { supported.contains($0) }
      if !languages.isEmpty {
        request.recognitionLanguages = languages
      }
    } else {
      request.recognitionLanguages = textLanguages
    }

    let handler = VNImageRequestHandler(cgImage: image.cgImage, orientation: image.orientation, options: [:])
    do {
      try handler.perform([request])
    } catch {
      throw PocketVisionFailure(code: "ERR_POCKET_VISION_TEXT", message: error.localizedDescription)
    }

    var lines: [[String: Any]] = []
    for observation in request.results ?? [] {
      guard let candidate = observation.topCandidates(1).first else { continue }
      let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
      if text.isEmpty { continue }
      var line = normalisedBox(observation.boundingBox)
      line["text"] = text
      line["confidence"] = Double(candidate.confidence)
      line["angle"] = angle(observation, width: image.width, height: image.height)
      line["block"] = NSNull()
      lines.append(line)
    }

    return [
      "width": image.width,
      "height": image.height,
      "engine": "apple-vision",
      "lines": lines,
    ]
  }

  static func detectBarcodes(uri: String) throws -> [String: Any] {
    let image = try loadImage(uri: uri)
    let request = VNDetectBarcodesRequest()
    request.symbologies = [.ean13, .ean8, .upce, .code128, .itf14, .i2of5, .i2of5Checksum]

    let handler = VNImageRequestHandler(cgImage: image.cgImage, orientation: image.orientation, options: [:])
    do {
      try handler.perform([request])
    } catch {
      throw PocketVisionFailure(code: "ERR_POCKET_VISION_BARCODE", message: error.localizedDescription)
    }

    var barcodes: [[String: Any]] = []
    for observation in request.results ?? [] {
      guard let payload = observation.payloadStringValue, !payload.isEmpty else { continue }
      var barcode = normalisedBox(observation.boundingBox)
      barcode["data"] = payload
      barcode["type"] = typeName(observation.symbology)
      barcode["confidence"] = Double(observation.confidence)
      barcodes.append(barcode)
    }

    return [
      "width": image.width,
      "height": image.height,
      "barcodes": barcodes,
    ]
  }

  // MARK: - Helpers

  static func typeName(_ symbology: VNBarcodeSymbology) -> String {
    switch symbology {
    case .ean13:
      // Vision has no UPC-A symbology: a UPC-A code is reported as EAN-13 with a leading 0.
      return "ean13"
    case .ean8:
      return "ean8"
    case .upce:
      return "upc_e"
    case .code128:
      return "code128"
    case .itf14, .i2of5, .i2of5Checksum:
      return "itf"
    default:
      return "other"
    }
  }

  /// Vision boxes are normalised with a bottom-left origin; the app uses a top-left origin.
  static func normalisedBox(_ box: CGRect) -> [String: Any] {
    let x = clamp(Double(box.minX))
    let y = clamp(1.0 - Double(box.maxY))
    let width = clamp(Double(box.width))
    let height = clamp(Double(box.height))
    return ["x": x, "y": y, "width": width, "height": height]
  }

  /// Angle of the text baseline in degrees, clockwise positive (the same convention as ML Kit).
  static func angle(_ observation: VNRecognizedTextObservation, width: Int, height: Int) -> Double {
    let dx = Double(observation.topRight.x - observation.topLeft.x) * Double(width)
    // Vision's y axis points up; flip it so a line that falls to the right is a positive angle.
    let dy = Double(observation.topLeft.y - observation.topRight.y) * Double(height)
    if dx == 0 && dy == 0 { return 0 }
    return atan2(dy, dx) * 180.0 / Double.pi
  }

  static func clamp(_ value: Double) -> Double {
    if value.isNaN { return 0 }
    return min(1.0, max(0.0, value))
  }

  static func fileURL(from uri: String) throws -> URL {
    if uri.hasPrefix("file://") {
      if let url = URL(string: uri), url.isFileURL {
        return url
      }
      // An unencoded path (for example with spaces) is not a valid URL string.
      let path = String(uri.dropFirst("file://".count))
      return URL(fileURLWithPath: path.removingPercentEncoding ?? path)
    }
    if uri.hasPrefix("/") {
      return URL(fileURLWithPath: uri)
    }
    throw PocketVisionFailure(
      code: "ERR_POCKET_VISION_URI",
      message: "Only photos stored on this device (file:// URIs) can be read."
    )
  }

  static func loadImage(uri: String) throws -> PocketVisionImage {
    let url = try fileURL(from: uri)
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else {
      throw PocketVisionFailure(code: "ERR_POCKET_VISION_IMAGE", message: "Could not open the photo.")
    }

    var orientation = CGImagePropertyOrientation.up
    if let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let raw = (properties[kCGImagePropertyOrientation] as? NSNumber)?.uint32Value,
      let exif = CGImagePropertyOrientation(rawValue: raw)
    {
      orientation = exif
    }

    let rotated: Bool
    switch orientation {
    case .left, .leftMirrored, .right, .rightMirrored:
      rotated = true
    default:
      rotated = false
    }
    return PocketVisionImage(
      cgImage: cgImage,
      orientation: orientation,
      width: rotated ? cgImage.height : cgImage.width,
      height: rotated ? cgImage.width : cgImage.height
    )
  }
}
