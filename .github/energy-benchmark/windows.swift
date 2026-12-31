// Prints on-screen windows as JSON: owner pid, layer and bounds.
// Window titles need Screen Recording permission, so readiness only uses
// owner pid and size, which CGWindowListCopyWindowInfo always reports.
import CoreGraphics
import Foundation

let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
let windows = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] ?? []
var result: [[String: Any]] = []
for window in windows {
    let bounds = window[kCGWindowBounds as String] as? [String: Any] ?? [:]
    result.append([
        "pid": window[kCGWindowOwnerPID as String] as? Int ?? 0,
        "layer": window[kCGWindowLayer as String] as? Int ?? 0,
        "owner": window[kCGWindowOwnerName as String] as? String ?? "",
        "width": bounds["Width"] as? Double ?? 0,
        "height": bounds["Height"] as? Double ?? 0,
    ])
}
let data = try JSONSerialization.data(withJSONObject: result)
print(String(data: data, encoding: .utf8)!)
