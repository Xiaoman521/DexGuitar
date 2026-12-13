// Decode only the chosen movie. Image times and PCM use the same presentation clock.
import AVFoundation
import ImageIO
import Foundation
import UniformTypeIdentifiers
import CoreML
import Vision

let args = CommandLine.arguments
func fail(_ m:String) -> Never {
    FileHandle.standardError.write(Data((m+"\n").utf8))
    exit(2)
}
let backing=args.count == 4 && args[3]=="--backing"
let preview=args.count == 5 && args[3]=="--identify"
let classify=preview || (args.count == 5 && args[3]=="--classify")
guard args.count == 3 || backing || classify else {fail("Expected media and output directory")}
let url=URL(fileURLWithPath:args[1])
let out=URL(fileURLWithPath:args[2])
let asset=AVURLAsset(url:url)
let seconds=asset.duration.seconds
guard seconds.isFinite, seconds > 0.15, seconds <= (backing ? 300.05 : 30.05),
      let audio=asset.tracks(withMediaType:.audio).first, backing || !asset.tracks(withMediaType:.video).isEmpty else {
    fail("Check media duration and audio track.")
}
if !preview {
    let rate=backing ? 44100 : 24000
    let channels=backing ? 2 : 1
    let bytesPerFrame=channels*2
    let decoder=try AVAssetReader(asset:asset)
    let pcm=AVAssetReaderTrackOutput(track:audio,outputSettings:[
        AVFormatIDKey:kAudioFormatLinearPCM, AVSampleRateKey:rate, AVNumberOfChannelsKey:channels,
        AVLinearPCMIsFloatKey:false, AVLinearPCMBitDepthKey:16, AVLinearPCMIsBigEndianKey:false])
    decoder.add(pcm)
    guard decoder.startReading() else {fail("Cannot read audio")}
    var samples=Data(count:Int(ceil(seconds*Double(rate)))*bytesPerFrame)
    var copied=0
    while let sample=pcm.copyNextSampleBuffer() {
        guard let data=CMSampleBufferGetDataBuffer(sample) else {continue}
        let timestamp=CMSampleBufferGetPresentationTimeStamp(sample).seconds
        guard timestamp.isFinite, timestamp >= -1, timestamp <= seconds else {continue}
        let start=Int((timestamp*Double(rate)).rounded())*bytesPerFrame
        let first=max(0,-start),target=max(0,start)
        let length=min(CMBlockBufferGetDataLength(data)-first,samples.count-target)
        if length>0 {
            let status=samples.withUnsafeMutableBytes{ptr in
                CMBlockBufferCopyDataBytes(data,atOffset:first,dataLength:length,destination:ptr.baseAddress!.advanced(by:target))
            }
            if status==kCMBlockBufferNoErr {copied+=length}
        }
    }
    guard copied>0,decoder.status == .completed else {fail("Cannot decode audio")}
    try samples.write(to:out.appendingPathComponent("audio.pcm"))
}
if backing {exit(0)}
// Run the optional classifier only on the frames already sampled for transcription.
// A missing or unsupported model must not prevent frame or audio extraction.
func guitarClassifier() throws -> VNCoreMLRequest {
    let compiled = try MLModel.compileModel(at: URL(fileURLWithPath: args[4]))
    defer {try? FileManager.default.removeItem(at: compiled)}
    let config = MLModelConfiguration()
    config.computeUnits = .cpuOnly
    let model = try MLModel(contentsOf: compiled, configuration: config)
    let request = VNCoreMLRequest(model: try VNCoreMLModel(for: model))
    request.imageCropAndScaleOption = .centerCrop
    return request
}
let classifier = classify ? try? guitarClassifier() : nil
var guitarScores = [[Float]]()
let image=AVAssetImageGenerator(asset:asset)
image.appliesPreferredTrackTransform=true
image.maximumSize=CGSize(width:1080,height:1080)
image.requestedTimeToleranceBefore=CMTime(seconds:0.04,preferredTimescale:600)
image.requestedTimeToleranceAfter=image.requestedTimeToleranceBefore
let count=min(15,max(3,Int(ceil(seconds*1.5))))
var stamps=[Double]()
for i in 0..<count {
    let at=(Double(i)+0.18)*seconds/Double(count)
    var actual=CMTime.zero
    guard let frame=try? image.copyCGImage(at:CMTime(seconds:at,preferredTimescale:600),actualTime:&actual) else {continue}
    if !preview {
        let path=out.appendingPathComponent("frame-\(stamps.count).jpg")
        let enc=CGImageDestinationCreateWithURL(path as CFURL,UTType.jpeg.identifier as CFString,1,nil)!
        CGImageDestinationAddImage(enc,frame,[kCGImageDestinationLossyCompressionQuality:0.86] as CFDictionary)
        guard CGImageDestinationFinalize(enc) else {fail("Frame encoding failed")}
    }
    stamps.append(actual.seconds)
    if let request = classifier {
        let handler = VNImageRequestHandler(cgImage: frame, options: [:])
        if (try? handler.perform([request])) != nil, let results = request.results as? [VNClassificationObservation] {
            let pair = ["acoustic guitar", "electric guitar"].map { label in
                results.first(where: {$0.identifier == label})?.confidence ?? 0
            }
            guitarScores.append(pair)
        }
    }
}
guard !stamps.isEmpty else {fail("Video decoding failed")}
let meta=try JSONSerialization.data(withJSONObject:["duration":seconds,"frames":stamps,"guitarScores":guitarScores])
FileHandle.standardOutput.write(meta)
