// Local-only phone video to Riptide body landmarks. Requires macOS 14+.
// No network, no saved images, and no upload. The user chooses the input/output.
import Foundation
import AVFoundation
import Vision
import simd

@available(macOS 14.0, *)
func capture() throws {
    guard CommandLine.arguments.count == 3 else {
        throw NSError(domain: "BodyCapture", code: 1, userInfo: [NSLocalizedDescriptionKey:"Usage: body-capture INPUT.mov OUTPUT.json"])
    }
    let input = URL(fileURLWithPath: CommandLine.arguments[1])
    let output = URL(fileURLWithPath: CommandLine.arguments[2])
    guard !FileManager.default.fileExists(atPath: output.path) else {
        throw NSError(domain: "BodyCapture", code: 2, userInfo: [NSLocalizedDescriptionKey:"Output already exists. Choose a new file."])
    }
    let asset = AVURLAsset(url: input)
    let duration = CMTimeGetSeconds(asset.duration)
    guard duration.isFinite && duration >= 0.2 && duration <= 30 else {
        throw NSError(domain: "BodyCapture", code: 3, userInfo: [NSLocalizedDescriptionKey:"Trim the video to between 0.2 and 30 seconds."])
    }
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 1280, height: 1280)
    generator.requestedTimeToleranceBefore = CMTime(value: 1, timescale: 24)
    generator.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 24)
    let joints: [(String, VNHumanBodyPose3DObservation.JointName)] = [
        ("root", .root), ("centerShoulder", .centerShoulder), ("centerHead", .centerHead),
        ("leftShoulder", .leftShoulder), ("leftElbow", .leftElbow), ("leftWrist", .leftWrist),
        ("rightShoulder", .rightShoulder), ("rightElbow", .rightElbow), ("rightWrist", .rightWrist),
        ("leftHip", .leftHip), ("leftKnee", .leftKnee), ("leftAnkle", .leftAnkle),
        ("rightHip", .rightHip), ("rightKnee", .rightKnee), ("rightAnkle", .rightAnkle),
        ("spine", .spine), ("topHead", .topHead)
    ]
    var frames: [[String: Any]] = []
    var accepted = 0
    for index in 0..<Int(ceil(duration * 12)) {
        let t = Double(index) / 12
        var points: [String: [Double]] = [:]
        autoreleasepool {
            do {
                let image = try generator.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil)
                let request = VNDetectHumanBodyPose3DRequest()
                try VNImageRequestHandler(cgImage: image, orientation: .up).perform([request])
                if let body = request.results?.first, let root = try? body.cameraRelativePosition(.root).columns.3 {
                    for (name, joint) in joints {
                        guard let matrix = try? body.cameraRelativePosition(joint) else { continue }
                        let p = matrix.columns.3 - root
                        if p.x.isFinite && p.y.isFinite && p.z.isFinite {
                            // The camera space uses its own X/Y and Z basis. No
                            // per-joint confidence is reported by this 3D request.
                            points[name] = [Double(p.x), Double(p.y), Double(p.z)]
                        }
                    }
                }
            } catch { /* a failed sample is explicit missing data */ }
        }
        if points.count >= 4 { accepted += 1 }
        frames.append(["t":t, "points":points])
    }
    guard accepted >= 2 else {
        throw NSError(domain:"BodyCapture", code:4, userInfo:[NSLocalizedDescriptionKey:"Not enough body frames. Film one person, head to feet, with a stationary camera."])
    }
    let data = try JSONSerialization.data(withJSONObject:["version":1,"space":"x-right-y-up-z-toward-camera","frames":frames], options:[.sortedKeys])
    try data.write(to:output, options:[.withoutOverwriting])
    print("Detected \(accepted)/\(frames.count) frames. Import \(output.lastPathComponent) in Riptide.")
}
if #available(macOS 14.0, *) {
    do { try capture() } catch { fputs("\(error.localizedDescription)\n", stderr); exit(1) }
} else { fputs("Requires macOS 14 or later.\n", stderr); exit(1) }
