// macOS PDFKit page helper for the rules package. PDFKit memory-maps the file,
// so it also reads the 0.4–2 GB EIA reports.
//
//   pdfpage text <pdf> <page>                  text layer of one page (1-based)
//   pdfpage render <pdf> <page> <scale> <png>  page image, for checking OCR by eye
import AppKit
import PDFKit

let args = CommandLine.arguments
func usage() -> Never {
  FileHandle.standardError.write("usage: pdfpage text <pdf> <page> | pdfpage render <pdf> <page> <scale> <png>\n".data(using: .utf8)!)
  exit(2)
}
guard args.count >= 4, let doc = PDFDocument(url: URL(fileURLWithPath: args[2])), let n = Int(args[3]),
      let page = doc.page(at: n - 1) else { usage() }

switch args[1] {
case "text":
  print(page.string ?? "")
case "render":
  guard args.count >= 6, let scale = Double(args[4]) else { usage() }
  let box = page.bounds(for: .mediaBox)
  let w = Int(box.width * scale), h = Int(box.height * scale)
  guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { exit(1) }
  ctx.setFillColor(NSColor.white.cgColor)
  ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  ctx.scaleBy(x: scale, y: scale)
  page.draw(with: .mediaBox, to: ctx)
  let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[5]))
default:
  usage()
}
