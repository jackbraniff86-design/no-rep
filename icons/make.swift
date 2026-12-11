import AppKit
// Draws the app icon: black tile, coral "NO REP". Run: swift icons/make.swift <out.png> <size>
let size = Int(CommandLine.arguments[2])!
let k = CGFloat(size) / 1024
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor.black.setFill()
NSRect(x: 0, y: 0, width: size, height: size).fill()
let coral = NSColor(red: 1.0, green: 0.42, blue: 0.37, alpha: 1)
let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 290 * k, weight: .black), .foregroundColor: coral, .kern: -10 * k]
("NO" as NSString).draw(at: NSPoint(x: 150 * k, y: 500 * k), withAttributes: attrs)
("REP" as NSString).draw(at: NSPoint(x: 150 * k, y: 230 * k), withAttributes: attrs)
coral.setFill()
NSRect(x: 160 * k, y: 185 * k, width: 700 * k, height: 40 * k).fill()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
