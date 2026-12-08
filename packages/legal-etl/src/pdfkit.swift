// macOS PDFKit and Vision helpers for the legal ETL.
//
//   pdfkit ocr <pdf> <page> [topFraction] [scale,scale,...]
//     OCR of the top of a page, for scanned gazette pages without a usable
//     text layer. Thai digits such as ๔ ๕ ๘ ๙ are easily confused in old scans,
//     so the page is rendered at several scales. One line per reading:
//     scale<TAB>candidate<TAB>line | line | ...
//
//   pdfkit info <pdf>
//     Page count, Info dictionary and sampled text-layer size as JSON, for PDFs
//     too large to load into memory (PDFKit memory-maps the file).
import AppKit
import PDFKit
import Vision

let args = CommandLine.arguments
func usage() -> Never {
  FileHandle.standardError.write("usage: pdfkit ocr <pdf> <page> [topFraction] [scales] | pdfkit info <pdf>\n".data(using: .utf8)!)
  exit(2)
}
guard args.count >= 3, let doc = PDFDocument(url: URL(fileURLWithPath: args[2])) else { usage() }

if args[1] == "info" {
  let n = doc.pageCount
  let sample = Set([0, 1, 2] + (0..<12).map { i in i * max(0, n - 1) / 11 }).filter { $0 < n }.sorted()
  var chars = 0, pagesWithText = 0
  for i in sample {
    let c = (doc.page(at: i)?.string ?? "").filter { !$0.isWhitespace }.count
    chars += c
    if c > 50 { pagesWithText += 1 }
  }
  var info: [String: String] = [:]
  let iso = ISO8601DateFormatter()
  for (k, v) in doc.documentAttributes ?? [:] {
    let key = "\(k)".replacingOccurrences(of: "PDFDocument", with: "").replacingOccurrences(of: "Attribute", with: "")
    info[key] = (v as? Date).map { iso.string(from: $0) } ?? "\(v)"
  }
  let out: [String: Any] = ["pageCount": n, "info": info, "hasTextLayer": pagesWithText > 0, "textChars": chars,
                            "page1Text": doc.page(at: 0)?.string ?? ""]
  print(String(data: try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]), encoding: .utf8)!)
  exit(0)
}

guard args[1] == "ocr", args.count >= 4, let pageNo = Int(args[3]), let page = doc.page(at: pageNo - 1) else { usage() }
let top = args.count > 4 ? CGFloat(Double(args[4])!) : 0.2
let scales = (args.count > 5 ? args[5] : "3").split(separator: ",").compactMap { Double($0) }.map { CGFloat($0) }
let candidates = 3

for scale in scales {
  let box = page.bounds(for: .mediaBox)
  let w = Int(box.width * scale), h = Int(box.height * scale * top)
  guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { continue }
  ctx.setFillColor(NSColor.white.cgColor)
  ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  // Keep only the top `top` of the page: shift the page down so its top edge meets the bitmap's top.
  ctx.translateBy(x: 0, y: -box.height * scale * (1 - top))
  ctx.scaleBy(x: scale, y: scale)
  page.draw(with: .mediaBox, to: ctx)
  guard let image = ctx.makeImage() else { continue }
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = .accurate
  req.recognitionLanguages = ["th-TH", "en-US"]
  req.usesLanguageCorrection = false
  try? VNImageRequestHandler(cgImage: image, options: [:]).perform([req])
  let lines = (req.results ?? []).sorted { $0.boundingBox.minY > $1.boundingBox.minY }.map { $0.topCandidates(candidates) }
  for k in 0..<candidates {
    // Reading k takes each line's k-th candidate, or its best one when it has fewer.
    let text = lines.compactMap { $0.count > k ? $0[k].string : $0.first?.string }.joined(separator: " | ")
    if k > 0 && !lines.contains(where: { $0.count > k }) { break }
    print("\(scale)\t\(k + 1)\t\(text)")
  }
}
