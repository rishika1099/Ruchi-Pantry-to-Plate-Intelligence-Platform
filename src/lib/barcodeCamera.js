import Reader from '@zxing/library/esm/core/oned/MultiFormatUPCEANReader'
import UPCEReader from '@zxing/library/esm/core/oned/UPCEReader'
import BarcodeFormat from '@zxing/library/esm/core/BarcodeFormat'
import BinaryBitmap from '@zxing/library/esm/core/BinaryBitmap'
import HybridBinarizer from '@zxing/library/esm/core/common/HybridBinarizer'
import { HTMLCanvasElementLuminanceSource } from '@zxing/library/esm/browser/HTMLCanvasElementLuminanceSource'

export function makeDecoder() {
  const reader = new Reader()
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  return video => {
    if (!video.videoWidth || video.readyState < 2) return
    // Only sample the central band. No image leaves this device.
    const width = video.videoWidth
    const height = Math.min(video.videoHeight, Math.round(width / 3))
    canvas.width = Math.min(width, 1280)
    canvas.height = Math.round(canvas.width * height / width)
    context.drawImage(video, 0, (video.videoHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height)
    const source = new HTMLCanvasElementLuminanceSource(canvas)
    try {
      const result = reader.decode(new BinaryBitmap(new HybridBinarizer(source)))
      const code = result.getText()
      return result.getBarcodeFormat() === BarcodeFormat.UPC_E ? UPCEReader.convertUPCEtoUPCA(code) : code
    } catch {
      // ZXing throws when a frame has no readable barcode.
      return null
    }
  }
}
