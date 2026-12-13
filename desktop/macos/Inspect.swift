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
let preview=(args.count == 5 || args.count == 7) && args[3]=="--identify"
let reference=args.count == 6 && args[3]=="--reference"
let excerpt=reference || (args.count == 6 && args[3]=="--excerpt")
let ranged=excerpt || (preview && args.count == 7)
let classify=preview || (args.count == 5 && args[3]=="--classify")
guard args.count == 3 || backing || classify || excerpt else {fail("Expected media and output directory")}
let url=URL(fileURLWithPath:args[1])
let out=URL(fileURLWithPath:args[2])
let asset=AVURLAsset(url:url)
let total=asset.duration.seconds
guard total.isFinite, total > 0.15, total <= (backing || ranged ? 300.05 : 30.05),
      let audio=asset.tracks(withMediaType:.audio).first, backing || !asset.tracks(withMediaType:.video).isEmpty else {
    fail("Check media duration and audio track.")
}
var range=CMTimeRange(start:.zero,duration:asset.duration)
if ranged {
    guard let start=Int64(args[args.count-2]),let end=Int64(args.last!),
          start>=0,start<end,end<=300050,end-start>=200,end-start<=(reference ? 300000 : 30000),
          Double(end)<=total*1000+1 else {fail("Invalid lesson interval")}
    range=CMTimeRange(start:CMTime(value:start,timescale:1000),
                      end:CMTimeMinimum(asset.duration,CMTime(value:end,timescale:1000)))
}
let seconds=range.duration.seconds
if excerpt {
    // Export just the picture and original audio on a new, zero-based timeline.
    // Re-encode rather than retaining samples before a non-keyframe cut.
    let output=out.appendingPathComponent("excerpt.mp4")
    let composition=AVMutableComposition()
    for source in [asset.tracks(withMediaType:.video)[0],audio] {
        guard let track=composition.addMutableTrack(withMediaType:source.mediaType,
                    preferredTrackID:kCMPersistentTrackID_Invalid) else {fail("No track")}
        let overlap=CMTimeRangeGetIntersection(range,otherRange:source.timeRange)
        guard overlap.duration.seconds>0 else {fail("No samples in selection")}
        do {try track.insertTimeRange(overlap,of:source,at:CMTimeSubtract(overlap.start,range.start))}
        catch {fail("Cannot read selected interval")}
        track.preferredTransform=source.preferredTransform
    }
    let preset=reference ? AVAssetExportPreset1280x720 : AVAssetExportPresetHighestQuality
    guard let export=AVAssetExportSession(asset:composition,presetName:preset),
          export.supportedFileTypes.contains(.mp4) else {fail("Cannot export video")}
    export.outputURL=output
    export.outputFileType = .mp4
    export.timeRange=CMTimeRange(start:.zero,duration:range.duration)
    let done=DispatchSemaphore(value:0)
    export.exportAsynchronously {done.signal()}
    done.wait()
    let result=AVURLAsset(url:output)
    guard export.status == .completed,abs(result.duration.seconds-seconds)<=0.05,
          result.duration.seconds<=(reference ? 300.05 : 30.05),!result.tracks(withMediaType:.video).isEmpty,
          !result.tracks(withMediaType:.audio).isEmpty else {fail("Invalid exported interval")}
    exit(0)
}
// Keep full-frame coverage and sample short motion sequences around
// transients. Energy changes choose frames only, never the plucking tool.
var motionTimes=[Double]()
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
    if !backing {
        let blocks=samples.count/480
        let regions=min(3,max(1,Int(seconds)))
        samples.withUnsafeBytes { raw in
            let pcm=raw.bindMemory(to:Int16.self)
            for region in 0..<regions {
                var best=0, peak=0, previous=0
                for j in (region*blocks/regions)..<((region+1)*blocks/regions) {
                    var energy=0
                    for k in j*240..<(j+1)*240 { energy+=abs(Int(pcm[k])) }
                    if previous>0 && j>=7 && j+7<blocks && energy-previous>best {
                        best=energy-previous
                        peak=j
                    }
                    previous=energy
                }
                if best>0 {
                    for offset in [-6,0,6] { motionTimes.append(Double(peak+offset)/100) }
                }
            }
        }
    }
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
let views=(0..<count).map { range.start.seconds+(Double($0)+0.18)*seconds/Double(count) }
for at in (views+motionTimes).sorted() {
    if let last=stamps.last, abs(at-last)<0.018 {continue}
    var actual=CMTime.zero
    guard let frame=try? image.copyCGImage(at:CMTime(seconds:at,preferredTimescale:600),actualTime:&actual) else {continue}
    if let last=stamps.last, actual.seconds<=last {continue}
    if !preview {
        let path=out.appendingPathComponent("frame-\(stamps.count).jpg")
        let enc=CGImageDestinationCreateWithURL(path as CFURL,UTType.jpeg.identifier as CFString,1,nil)!
        CGImageDestinationAddImage(enc,frame,[kCGImageDestinationLossyCompressionQuality:0.86] as CFDictionary)
        guard CGImageDestinationFinalize(enc) else {fail("Frame encoding failed")}
    }
    stamps.append(actual.seconds)
    if views.contains(at), let request = classifier {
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
